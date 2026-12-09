'use strict';

// Environment variables are set in the Catalyst console for this function. Never commit values.
// Only the variables for the routes this function serves are read here.
function httpsUrl(value, fallback, name) {
  const url = String(value || fallback)
    .trim()
    .replace(/\/+$/, '');
  if (!/^https:\/\/[^/\s]+$/.test(url)) throw new Error(`${name} must be an https origin with no path`);
  return url;
}

function boundedInt(value, fallback, min, max) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.trunc(n))) : fallback;
}

function safeName(value, fallback, name) {
  const v = String(value || fallback).trim();
  if (!/^[A-Za-z0-9][A-Za-z0-9 _.-]{0,79}$/.test(v))
    throw new Error(`${name} contains characters that are not allowed`);
  return v;
}
function unitFloat(value, fallback) {
  const n = Number.parseFloat(value);
  return Number.isFinite(n) && n > 0 && n <= 1 ? n : fallback;
}

// Staff API signing secrets (staff.js). Needed only when the staff API is on. Two are accepted so a secret can be rotated: set the new
// one as STAFF_API_SECRET and move the old one to STAFF_API_SECRET_PREVIOUS until the CRM function has been updated.
function staffSecrets(env) {
  if (env.PORTAL_STAFF_API_ENABLED !== 'true') return [];
  const secrets = [env.STAFF_API_SECRET, env.STAFF_API_SECRET_PREVIOUS]
    .map(v => String(v || '').trim())
    .filter(Boolean);
  if (!secrets.length) throw new Error('STAFF_API_SECRET is required when PORTAL_STAFF_API_ENABLED is true');
  if (secrets.some(v => v.length < 32)) throw new Error('The staff API secrets must be at least 32 characters');
  return Object.freeze(secrets);
}

// Website sync route signing secrets (websiteSyncRoute.js, task T15b): the signed route the CRM's nightly function (A9)
// calls to ask the portal to re-read a record and push it (professional-register-spec.md, section 10, D12). A9 is a
// scheduled CRM system function, not a logged-in staff member, so it does not share STAFF_API_SECRET - a leak of one
// secret must not let a caller use the other route. Same two-secret rotation convention as staffSecrets above, gated
// on the same PORTAL_WEBSITE_SYNC_ENABLED switch the rest of the website feed uses (no separate switch for the route).
// Fail safe: a missing or short secret turns the whole website sync off and logs why. It never stops the function starting
// (a missing secret once took the whole portal down).
function websiteSyncState(env) {
  if (env.PORTAL_WEBSITE_SYNC_ENABLED !== 'true') return { enabled: false, secrets: Object.freeze([]) };
  const secrets = [env.WEBSITE_SYNC_SECRET, env.WEBSITE_SYNC_SECRET_PREVIOUS]
    .map(v => String(v || '').trim())
    .filter(Boolean);
  const problem = !secrets.length
    ? 'WEBSITE_SYNC_SECRET is not set'
    : secrets.some(v => v.length < 32)
      ? 'the website sync secrets must be at least 32 characters'
      : '';
  if (problem) {
    console.error('website_sync_disabled', { reason: problem + ', so website sync is off' });
    return { enabled: false, secrets: Object.freeze([]) };
  }
  return { enabled: true, secrets: Object.freeze(secrets) };
}

function loadConfig(env = process.env) {
  const websiteSync = websiteSyncState(env);
  return Object.freeze({
    crmApiDomain: httpsUrl(env.CRM_API_DOMAIN, 'https://www.zohoapis.eu', 'CRM_API_DOMAIN'),
    crmConnectionName: String(env.CRM_CONNECTION_NAME || 'zohocrm').trim(),
    loqateBaseUrl: httpsUrl(env.LOQATE_API_BASE_URL, 'https://api.addressy.com', 'LOQATE_API_BASE_URL'),
    loqateKey: String(env.LOQATE_API_KEY || ''),
    loqateCountries: String(env.LOQATE_COUNTRY_FILTER || '').trim(),
    loqateMaxResults: boundedInt(env.LOQATE_MAX_RESULTS, 40, 1, 100),
    recordsEnabled: env.PORTAL_RECORDS_ENABLED === 'true',
    registerEnabled: env.PORTAL_REGISTER_ENABLED === 'true',
    registerWritesEnabled: env.PORTAL_REGISTER_WRITES_ENABLED === 'true',
    businessListingsEnabled: env.PORTAL_BUSINESS_LISTINGS_ENABLED === 'true',
    businessListingWritesEnabled: env.PORTAL_BUSINESS_LISTING_WRITES_ENABLED === 'true',
    businessListingModule:
      env.PORTAL_BUSINESS_LISTING_MODULE && /^[A-Za-z][A-Za-z0-9_]{0,79}$/.test(env.PORTAL_BUSINESS_LISTING_MODULE)
        ? env.PORTAL_BUSINESS_LISTING_MODULE
        : '',
    // Most business listings one member may own. PR #170 sets no number, so 0 (unset) means no limit. Open question.
    registerMaxListings: boundedInt(env.PORTAL_REGISTER_MAX_LISTINGS, 0, 0, 1000),
    // Register_Entries is proposed in PR #170. Require an explicit Development CRM mapping.
    registerModule:
      env.PORTAL_REGISTER_MODULE && /^[A-Za-z][A-Za-z0-9_]{0,79}$/.test(env.PORTAL_REGISTER_MODULE)
        ? env.PORTAL_REGISTER_MODULE
        : '',
    // Source field on the Membership record for Register_Entries.Membership_Number (PR #170 section 3). The field is not
    // named anywhere in the portal yet, so nothing is copied until it is set.
    registerMembershipNumberField:
      env.PORTAL_REGISTER_MEMBERSHIP_NUMBER_FIELD &&
      /^[A-Za-z][A-Za-z0-9_]{0,79}$/.test(env.PORTAL_REGISTER_MEMBERSHIP_NUMBER_FIELD)
        ? env.PORTAL_REGISTER_MEMBERSHIP_NUMBER_FIELD
        : '',
    renewalAccountEnabled: env.PORTAL_RENEWAL_ACCOUNT_ENABLED === 'true',
    vouchersEnabled: env.PORTAL_VOUCHERS_ENABLED === 'true',
    voucherModule: safeName(env.PORTAL_VOUCHER_MODULE, 'Discount_Voucher', 'PORTAL_VOUCHER_MODULE'),
    // Staff API for the CRM Staff Workspace widget: signed requests from a CRM function, checked against the CRM user. Off unless 'true'.
    // The roles are CRM profile or role names allowed to use it. An empty list allows nobody.
    staffApiEnabled: env.PORTAL_STAFF_API_ENABLED === 'true',
    staffApiSecrets: staffSecrets(env),
    staffApiRoles: String(env.PORTAL_STAFF_API_ROLES || '')
      .split(',')
      .map(s => s.trim())
      .filter(Boolean),
    // Staff can create a Stripe Checkout link for a customer (POST /staff/payment-link). Off unless 'true'. Test mode only, like all checkout.
    staffPaymentLinksEnabled: env.PORTAL_STAFF_PAYMENT_LINKS_ENABLED === 'true',
    // Staff-mode underwriting rules (insurance.js evaluateRules, checkout.js resolveStaffRules), staff routes only: a salon wage roll over 125,000
    // and 5 to 10 named people are accepted and flagged (Referral_Reason), extra salons and a second equipment address are stored as further
    // premises rows. Customers keep today's rules. Off unless 'true'. Field names are the CRM construction fields note's own.
    staffRules: Object.freeze({
      enabled: env.PORTAL_STAFF_RULES_ENABLED === 'true',
      reasonField: safeName(
        env.PORTAL_STAFF_REFERRAL_REASON_FIELD,
        'Referral_Reason',
        'PORTAL_STAFF_REFERRAL_REASON_FIELD',
      ),
      approvalConfirmedField: safeName(
        env.PORTAL_STAFF_EXTRA_APPROVAL_FIELD,
        'Extra_Staff_Approval_Confirmed',
        'PORTAL_STAFF_EXTRA_APPROVAL_FIELD',
      ),
      approvalReferenceField: safeName(
        env.PORTAL_STAFF_APPROVAL_REFERENCE_FIELD,
        'Approval_Reference',
        'PORTAL_STAFF_APPROVAL_REFERENCE_FIELD',
      ),
      premisesRoleField: safeName(
        env.PORTAL_STAFF_PREMISES_ROLE_FIELD,
        'Premises_Role',
        'PORTAL_STAFF_PREMISES_ROLE_FIELD',
      ),
    }),
    // A staff payment link for a policy that has a Referral Reason and no Referral Cleared On is refused (REFERRAL_NOT_CLEARED). Off unless 'true'.
    // Field names are the CRM construction fields note's own; overridable if the CRM team renames them.
    staffReferralBlock: Object.freeze({
      enabled: env.PORTAL_STAFF_REFERRAL_BLOCK_ENABLED === 'true',
      reasonField: safeName(
        env.PORTAL_STAFF_REFERRAL_REASON_FIELD,
        'Referral_Reason',
        'PORTAL_STAFF_REFERRAL_REASON_FIELD',
      ),
      clearedOnField: safeName(
        env.PORTAL_STAFF_REFERRAL_CLEARED_ON_FIELD,
        'Referral_Cleared_On',
        'PORTAL_STAFF_REFERRAL_CLEARED_ON_FIELD',
      ),
      // Single-line field on Insurance_Policy holding the hash of the answers a staff referral was recorded for; a cleared referral is honoured only
      // for the same answers (checkout.js, REFERRAL_ANSWERS_CHANGED).
      answersHashField: safeName(
        env.PORTAL_STAFF_REFERRAL_ANSWERS_HASH_FIELD,
        'Referral_Answers_Hash',
        'PORTAL_STAFF_REFERRAL_ANSWERS_HASH_FIELD',
      ),
    }),
    // Staff versions of the customer portal routes (docs: Staff Workspace Round 2 spec, W9). Each group has its own switch, off unless 'true'.
    staffContactEnabled: env.PORTAL_STAFF_CONTACT_ENABLED === 'true',
    // Staff versions of the customer portal routes (Staff Workspace Round 2 spec, W9). Each group has its own switch, off unless 'true'.
    staffRenewalsEnabled: env.PORTAL_STAFF_RENEWALS_ENABLED === 'true',
    // Staff versions of the customer portal routes (Staff Workspace Round 2 spec, W9). Each group has its own switch, off unless 'true'.
    staffDocumentsEnabled: env.PORTAL_STAFF_DOCUMENTS_ENABLED === 'true',
    // Staff versions of the customer portal routes (Staff Workspace Round 2 spec, W9). Each group has its own switch, off unless 'true'.
    staffAccountEnabled: env.PORTAL_STAFF_ACCOUNT_ENABLED === 'true',
    // Staff versions of the customer portal routes (Staff Workspace Round 2 spec, W9). Each group has its own switch, off unless 'true'.
    staffRegisterEnabled: env.PORTAL_STAFF_REGISTER_ENABLED === 'true',
    // The website sync (task T15) is not built. Off: the staff retry answers 'not available yet'. On: the retry marks the record Pending for it to pick up.
    websiteSyncEnabled: websiteSync.enabled,
    // Staff versions of the customer portal routes (Staff Workspace Round 2 spec, W9). Each group has its own switch, off unless 'true'.
    staffPaymentsEnabled: env.PORTAL_STAFF_PAYMENTS_ENABLED === 'true',
    // A waiver on a staff payment link (P5), which writes the Waive_Logs row. Off unless 'true'; also needs PORTAL_DISCOUNTS_ENABLED.
    staffVouchersEnabled: env.PORTAL_STAFF_VOUCHERS_ENABLED === 'true',
    // Staff versions of the customer portal routes (Staff Workspace Round 2 spec, W9). Each group has its own switch, off unless 'true'.
    staffSchoolsEnabled: env.PORTAL_STAFF_SCHOOLS_ENABLED === 'true',
    // The address lookup for staff (Loqate). Off unless 'true'.
    staffAddressEnabled: env.PORTAL_STAFF_ADDRESS_ENABLED === 'true',
    // The open-tab list kept per staff user (Catalyst Cache). Off unless 'true'.
    staffTabsEnabled: env.PORTAL_STAFF_TABS_ENABLED === 'true',
    // Associate to Full upgrade with the unused Associate fee credited (docs/delivery/cancellations-refunds-spec.md, section 3.6). Off unless 'true';
    // off, an upgrade is priced exactly as before (the full Full price, no credit).
    membershipUpgradeEnabled: env.PORTAL_MEMBERSHIP_UPGRADE_ENABLED === 'true',
    // The combined membership and insurance flow: the level is decided from the customer's answers, not chosen (docs/delivery/combined-membership-flow-spec.md).
    combinedFlowEnabled: env.PORTAL_COMBINED_FLOW_ENABLED === 'true',
    // Staff cancellation CONFIRM: ends the Stripe subscription and creates refunds (spec section 6.1). Needs PORTAL_CANCELLATIONS_ENABLED too, a test key,
    // and the CRM cancellation module. Off unless 'true'.
    cancellationWritesEnabled: env.PORTAL_CANCELLATION_WRITES_ENABLED === 'true',
    // Staff cancellation, downgrade and refund quotes (docs/delivery/cancellations-refunds-spec.md). Read only. Off unless 'true'.
    cancellationsEnabled: env.PORTAL_CANCELLATIONS_ENABLED === 'true',
    staffApiWindowSeconds: boundedInt(env.PORTAL_STAFF_API_WINDOW_SECONDS, 300, 30, 600),
    diagnosticsEnabled: env.PORTAL_DIAGNOSTICS_ENABLED === 'true',
    diagnosticsEmails: String(env.PORTAL_DIAGNOSTICS_EMAILS || '')
      .split(',')
      .map(s => s.trim().toLowerCase())
      .filter(Boolean),
    // Whole email domains (exact, or a subdomain of one) that may also use diagnostics, e.g. "beautyguild.com,a2zcloud.com".
    diagnosticsDomains: String(env.PORTAL_DIAGNOSTICS_DOMAINS || '')
      .split(',')
      .map(s => s.trim().toLowerCase().replace(/^@/, ''))
      .filter(d => /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(d)),
    // MTA R2: pro-rated extra branch and flat items on a current membership. Off until Creator handles the membership_change payment.
    // MTA R3: insurance change quotes (no writes, no payment yet). Off until the verification gate in docs/delivery/mta-r3-plan.md is cleared.
    // MTA R3-2: saving a quoted change as a revision and draft rows in the CRM. Needs the new CRM fields (docs/api-contracts/pricing-payments.md).
    // MTA R3-3: paying for a change (one checkout for the basket). Needs the writes switch too, Creator's handler and the FEE-MTA Stripe price.
    insuranceChangesPaymentEnabled: env.PORTAL_INSURANCE_CHANGES_PAYMENT === 'true',
    insuranceChangesWritesEnabled: env.PORTAL_INSURANCE_CHANGES_WRITES === 'true',
    // Policy_Revisions.Name is mandatory and not auto-numbered: a revision is named this prefix, a space and its quote id (default MTA).
    revisionNamePrefix: String(env.PORTAL_REVISION_NAME_PREFIX || 'MTA')
      .trim()
      .slice(0, 40),
    insuranceChangesEnabled: env.PORTAL_INSURANCE_CHANGES_ENABLED === 'true',
    membershipChangesEnabled: env.PORTAL_MEMBERSHIP_CHANGES_ENABLED === 'true',
    crmDraftsEnabled: env.PORTAL_CRM_DRAFTS_ENABLED === 'true',
    draftStatus: String(env.PORTAL_CRM_DRAFT_STATUS || 'Draft'),
    // A verified user with no CRM Contact gets one at first save. Set to 'false' to refuse instead.
    draftCreateContact: env.PORTAL_CRM_DRAFT_CREATE_CONTACT !== 'false',
    accreditationEnabled: env.PORTAL_CRM_DRAFTS_ENABLED === 'true' && env.PORTAL_CRM_ACCREDITATION_ENABLED === 'true',
    // Saved applications merged by id (T2): reads the recentIds the client sends just after a save, because CRM search can lag a
    // write. Off by default: recentIds are then ignored and the lists come from search only, as before.
    savedByIdEnabled: env.PORTAL_SAVED_BY_ID_ENABLED === 'true',
    // Edit a submitted, unpaid accreditation: back to Draft with its payment sessions expired (T6). Off: no edit route and checkout as before.
    editSubmittedEnabled: env.PORTAL_EDIT_SUBMITTED_ENABLED === 'true',
    dealStage: String(env.PORTAL_CRM_DRAFT_DEAL_STAGE || ''),
    // Journey_ID should be a unique CRM field so a repeated save cannot create a duplicate. Set this to 'false' only on a test system.
    draftRequireUnique: env.PORTAL_CRM_DRAFT_REQUIRE_UNIQUE !== 'false',
    schoolServicesEnabled: env.PORTAL_SCHOOL_SERVICES_ENABLED === 'true',
    schoolWritesEnabled: env.PORTAL_SCHOOL_WRITES_ENABLED === 'true',
    // School Image/Logo uploads go straight to the WordPress Media Library (the same Application Password the
    // CRM-to-WordPress sync uses); CRM only ever stores the returned media URL, never the file itself.
    schoolMediaEnabled: env.PORTAL_SCHOOL_MEDIA_ENABLED === 'true',
    wordpressBaseUrl: httpsUrl(env.WORDPRESS_BASE_URL, 'https://paula356.sg-host.com', 'WORDPRESS_BASE_URL'),
    wordpressUsername: String(env.WORDPRESS_USERNAME || 'BG A2ZCloud').trim(),
    wordpressAppPassword: String(env.WORDPRESS_APP_PASSWORD || ''),
    // Website feed: portal to WordPress (professional-register-spec.md, section 10, D12, task T15a). websiteSyncEnabled
    // already exists above (staffRegister.js's sync retry, G6); these two post type slugs are the new setting this task
    // adds, both empty until the website developer confirms the real ones (Q6) - websiteSync.js refuses to push when a
    // slug is empty even if the switch is on.
    websiteRegisterPostType:
      env.PORTAL_WEBSITE_REGISTER_POST_TYPE &&
      /^[A-Za-z][A-Za-z0-9-]{0,79}$/.test(env.PORTAL_WEBSITE_REGISTER_POST_TYPE)
        ? env.PORTAL_WEBSITE_REGISTER_POST_TYPE
        : '',
    websiteBusinessPostType:
      env.PORTAL_WEBSITE_BUSINESS_POST_TYPE &&
      /^[A-Za-z][A-Za-z0-9-]{0,79}$/.test(env.PORTAL_WEBSITE_BUSINESS_POST_TYPE)
        ? env.PORTAL_WEBSITE_BUSINESS_POST_TYPE
        : '',
    // Task T15b: the signed route A9 calls (websiteSyncRoute.js), its own secrets.
    websiteSyncRouteSecrets: websiteSync.secrets,
    // API name of the free-text "where you completed it" field on the CRM Qualifications module. Unset: the value is not sent.
    qualificationCentreField: String(env.PORTAL_QUALIFICATION_CENTRE_FIELD || '').trim(),
    creatorApiDomain: httpsUrl(env.CREATOR_API_DOMAIN, 'https://www.zohoapis.eu', 'CREATOR_API_DOMAIN'),
    creatorConnectionName: String(env.CREATOR_CONNECTION_NAME || 'zohocreator'),
    creatorAccountOwner: String(env.CREATOR_ACCOUNT_OWNER || 'beautyguild'),
    creatorAppLinkName: String(env.CREATOR_APP_LINK_NAME || 'beautyguild'),
    // The new Beauty Guild Payments app holds invoices and voucher redemptions; the older app still holds the school forms and reports.
    // Unset, it is the same app as above.
    creatorPaymentsAppLinkName: String(
      env.CREATOR_PAYMENTS_APP_LINK_NAME || env.CREATOR_APP_LINK_NAME || 'beautyguild',
    ),
    creatorInvoiceReport: String(env.CREATOR_INVOICES_REPORT || 'All_Invoice_Records'),
    // Set these only after confirming the school identifier API name and status in CRM.
    publicVerificationEnabled: env.PUBLIC_SCHOOL_VERIFICATION_ENABLED === 'true',
    schoolRegistrationModule: String(env.PUBLIC_SCHOOL_REGISTRATION_MODULE || 'Accounts').trim(),
    schoolRegistrationField: String(env.PUBLIC_SCHOOL_REGISTRATION_FIELD || '').trim(),
    schoolRegistrationCodeEnabled: env.SCHOOL_REGISTRATION_CODE_ENABLED === 'true',
    // The Accounts field that holds the staff-assigned registration code. While the switch above is off, a registration field
    // setting that names this field is refused (fails closed), so the code is never shown before the Verified gate is live.
    schoolRegistrationCodeField: String(env.SCHOOL_REGISTRATION_CODE_FIELD || 'Registration_Code').trim(),
    schoolActiveStatus: String(env.PUBLIC_SCHOOL_ACTIVE_STATUS || 'Verified').trim(),
    // The Training_Centre_Accred field that holds a course the school wants accredited that is not a GTi course. Empty: not asked for
    // or stored, and the application still needs one GTi course.
    accreditationOtherCourseField: String(env.ACC_OTHER_COURSE_FIELD || '').trim(),
    billingEnabled: env.PORTAL_BILLING_ENABLED === 'true',
    // Lets signed-out visitors price a membership (no account, no CRM access). Needs billing on as well.
    publicQuotesEnabled: env.PUBLIC_QUOTES_ENABLED === 'true',
    documentsEnabled: env.PORTAL_DOCUMENTS_ENABLED === 'true',
    // The Training_Centres fields that hold a public email and mobile shown on the website (school profile). Empty: the boxes are not shown and
    // nothing is written, so the portal never writes a field the CRM does not have yet.
    schoolPublicEmailField: String(env.SCHOOL_PUBLIC_EMAIL_FIELD || '').trim(),
    schoolPublicMobileField: String(env.SCHOOL_PUBLIC_MOBILE_FIELD || '').trim(),
    // The map pin on additional venues (Latitude, Longitude on the venue's own Training Centre). Off: venues read and write no
    // point, as before. Pairs with the client's VITE_PORTAL_VENUE_MAP_PIN.
    venueMapPinEnabled: env.PORTAL_VENUE_MAP_PIN_ENABLED === 'true',
    // Per-venue public email and mobile on additional venues, in the two fields above. Off: venues read and write neither, as
    // before. Pairs with the client's VITE_PORTAL_VENUE_PUBLIC_CONTACT.
    venuePublicContactEnabled: env.PORTAL_VENUE_PUBLIC_CONTACT_ENABLED === 'true',
    // The maximum class size field on TC_Course_Offering (spec 176, section 5). Empty: class size is not read or written, as before.
    // Pairs with the client's VITE_PORTAL_CLASS_SIZE.
    schoolClassSizeField: String(env.SCHOOL_CLASS_SIZE_FIELD || '').trim(),
    // The member's own contact preferences and phone and address (src/profile.js). Needs records on as well.
    profileEnabled: env.PORTAL_PROFILE_ENABLED === 'true',
    dashboardStagesEnabled: env.PORTAL_DASHBOARD_STAGES_ENABLED === 'true',
    // School referral code online (£10 off the joining fee) and the 30 day joining fee rule. Off unless 'true'. Needs billing on as well.
    discountsEnabled: env.PORTAL_DISCOUNTS_ENABLED === 'true',
    // Redeeming a bespoke voucher (reserving a use of it) has its own switch, off until the field checks and end-to-end tests pass.
    voucherRedemptionEnabled: env.PORTAL_VOUCHER_REDEMPTION_ENABLED === 'true',
    // API name of the Accreditation Reference on Training_Centre_Accred, which is the school code: `Name` (the autonumber). Set it to an
    // empty value to stop codes being checked.
    discountReferenceField: String(env.PORTAL_DISCOUNT_REFERENCE_FIELD ?? 'Name').trim(),
    workdriveApiDomain: httpsUrl(env.WORKDRIVE_API_DOMAIN, 'https://www.zohoapis.eu', 'WORKDRIVE_API_DOMAIN'),
    workdriveConnectionName: String(env.WORKDRIVE_CONNECTION_NAME || 'zohoworkdrive'),
    stripeSecretKey: String(env.STRIPE_SECRET_KEY || ''),
    portalPublicOrigin: String(env.PORTAL_PUBLIC_ORIGIN || ''),
    analyticsConnectionName: String(env.ANALYTICS_CONNECTION_NAME || 'analytics'),
    // Saving the flood/subsidence exclusion onto the policy (flood-subsidence-rules-spec.md, section 5 item 7).
    // Off by default: none of these three fields exist on Insurance_Policy in the live CRM yet (spec section 8, Q4).
    // Field names are the spec's own proposal, overridable once the CRM team settles on real ones.
    floodExclusionFlags: Object.freeze({
      enabled: env.PORTAL_FLOOD_EXCLUSION_FLAGS_ENABLED === 'true',
      floodField: String(env.PORTAL_FLOOD_EXCLUSION_FIELD || 'Flood_Exclusion_Applied').trim(),
      subsidenceField: String(env.PORTAL_SUBSIDENCE_EXCLUSION_FIELD || 'Subsidence_Exclusion_Applied').trim(),
      acknowledgedField: String(env.PORTAL_EXCLUSION_ACKNOWLEDGED_FIELD || 'Exclusion_Acknowledged_On').trim(),
    }),
    // Fold the monthly admin fee into the main recurring line, so Stripe shows one value per payment instead of two
    // (auto-renewals-spec.md, decision D10). Off by default: Creator must first agree it can post two Books lines
    // (the item's own monthly share and MEM-ADMIN) from the monthly_plan metadata alone (spec Q13/tracker QA-5).
    foldMonthlyAdminFeeEnabled: env.PORTAL_FOLD_MONTHLY_ADMIN_FEE === 'true',
    // Renewals, checkout side (auto-renewals-spec.md, decisions D2, D3, D8, section 8). Off by default: Stripe's behaviour here
    // (a billing anchor, a hard-capped subscription, pausing collection) is not yet confirmed against a real Stripe account (spec Q10).
    renewalBillingEnabled: env.PORTAL_RENEWAL_BILLING_ENABLED === 'true',
    renewalRatingEnabled: env.PORTAL_RENEWAL_RATING_ENABLED === 'true',
    // Auto-renewal opt-out and preference toggle (auto-renewals-spec.md, decisions D9, section 5, section 10 item 1-2).
    // Off by default: none of these fields or the log module exist in the live CRM yet (spec section 16, Q1 - the
    // wording itself also needs the Guild's compliance sign-off before this can go live, not before it can be built).
    autoRenewOptOut: Object.freeze({
      enabled: env.PORTAL_AUTO_RENEW_ENABLED === 'true',
      autoRenewField: String(env.PORTAL_AUTO_RENEW_FIELD || 'Auto_Renew').trim(),
      changedOnField: String(env.PORTAL_AUTO_RENEW_CHANGED_ON_FIELD || 'Auto_Renew_Changed_On').trim(),
      changedSourceField: String(env.PORTAL_AUTO_RENEW_CHANGED_SOURCE_FIELD || 'Auto_Renew_Changed_Source').trim(),
      consentVersionField: String(env.PORTAL_CONSENT_TEXT_VERSION_FIELD || 'Consent_Text_Version').trim(),
      consentGivenOnField: String(env.PORTAL_CONSENT_GIVEN_ON_FIELD || 'Consent_Given_On').trim(),
      // The CRM field that stores the territory on the policy (uk, ci, iom, gi, international). The CRM field is Territory_Code,
      // because Zoho reserves the label Territory. Empty (the default) means the territory is not written. It sits here because
      // it travels with the renewal fields, and is independent of the auto-renew switch above.
      territoryField: String(env.PORTAL_TERRITORY_FIELD || '').trim(),
      preferenceLogModule: String(env.PORTAL_RENEWAL_PREFERENCE_LOG_MODULE || 'Renewal_Preference_Log').trim(),
      // The log row's own field names (spec section 5: "one row per change: from, to, date and time, source and user").
      // Placeholder API names until the CRM developer brief settles on its own (spec section 16) - overridable like every field above.
      logRecordField: String(env.PORTAL_RENEWAL_LOG_RECORD_FIELD || 'Record_Id').trim(),
      logServiceField: String(env.PORTAL_RENEWAL_LOG_SERVICE_FIELD || 'Service').trim(),
      logFromField: String(env.PORTAL_RENEWAL_LOG_FROM_FIELD || 'From_Value').trim(),
      logToField: String(env.PORTAL_RENEWAL_LOG_TO_FIELD || 'To_Value').trim(),
      logChangedOnField: String(env.PORTAL_RENEWAL_LOG_CHANGED_ON_FIELD || 'Changed_On').trim(),
      logSourceField: String(env.PORTAL_RENEWAL_LOG_SOURCE_FIELD || 'Source').trim(),
      // Who made the change, written on the log row for a change made by staff (the CRM user's name and id). Placeholder API name like the rest.
      logChangedByField: String(env.PORTAL_RENEWAL_LOG_CHANGED_BY_FIELD || 'Changed_By').trim(),
    }),
    // Insurance risk checks (riskChecks.js). Each is off unless its switch is 'true', and a check that is on fails closed.
    risk: Object.freeze({
      sanctionsEnabled: env.PORTAL_RISK_SANCTIONS === 'true',
      floodEnabled: env.PORTAL_RISK_FLOOD === 'true',
      subsidenceEnabled: env.PORTAL_RISK_SUBSIDENCE === 'true',
      guildPhone: String(env.PORTAL_GUILD_PHONE || '01332 224830')
        .trim()
        .slice(0, 30),
      sanctionsThreshold: unitFloat(env.PORTAL_RISK_SANCTIONS_THRESHOLD, 0.88),
      // 0 (the default) treats the Government list as live however long ago it last changed: it is not always updated. Set 1 to 720 hours to block on old data.
      maxAgeHours: boundedInt(env.PORTAL_RISK_SANCTIONS_MAX_AGE_HOURS, 0, 0, 720),
      rowFloor: boundedInt(env.PORTAL_RISK_SANCTIONS_ROW_FLOOR, 40000, 1, 10000000),
      analytics: Object.freeze({
        apiDomain: httpsUrl(env.ANALYTICS_API_DOMAIN, 'https://analyticsapi.zoho.eu', 'ANALYTICS_API_DOMAIN'),
        orgId: String(env.ANALYTICS_ORG_ID || '').trim(),
        workspaceId: String(env.ANALYTICS_WORKSPACE_ID || '309854000000255068').trim(),
        table: safeName(env.ANALYTICS_SANCTIONS_TABLE, 'UK-Sanctions-List', 'ANALYTICS_SANCTIONS_TABLE'),
      }),
      creator: Object.freeze({
        apiDomain: httpsUrl(env.CREATOR_API_DOMAIN, 'https://www.zohoapis.eu', 'CREATOR_API_DOMAIN'),
        owner: String(env.CREATOR_ACCOUNT_OWNER || 'beautyguild'),
        app: String(env.CREATOR_RISK_APP_LINK_NAME || 'insurance-check'),
        floodReport: safeName(env.CREATOR_RISK_FLOOD_REPORT, 'All_Flood_Postcodes', 'CREATOR_RISK_FLOOD_REPORT'),
        subsidenceReport: safeName(
          env.CREATOR_RISK_SUBSIDENCE_REPORT,
          'Subsidence_Postcodes_Report',
          'CREATOR_RISK_SUBSIDENCE_REPORT',
        ),
      }),
    }),
    // Staff pick the wall and roof materials from the CRM list Construction_Materials (construction.js); the result and its reason are written to
    // the premises, and a Refer or Decline is a referral (Referral_Reason Construction) that blocks payment. Staff routes only. Off unless 'true'.
    // Names are the CRM construction fields note's own; any can be overridden once the CRM is built.
    staffConstruction: Object.freeze({
      enabled: env.PORTAL_STAFF_CONSTRUCTION_ENABLED === 'true',
      module: safeName(
        env.PORTAL_STAFF_CONSTRUCTION_MODULE,
        'Construction_Materials',
        'PORTAL_STAFF_CONSTRUCTION_MODULE',
      ),
      reasonField: safeName(
        env.PORTAL_STAFF_REFERRAL_REASON_FIELD,
        'Referral_Reason',
        'PORTAL_STAFF_REFERRAL_REASON_FIELD',
      ),
      // Fields of the Construction_Materials module.
      material: Object.freeze({
        name: safeName(env.PORTAL_STAFF_MATERIAL_NAME_FIELD, 'Name', 'PORTAL_STAFF_MATERIAL_NAME_FIELD'),
        appliesTo: safeName(
          env.PORTAL_STAFF_MATERIAL_APPLIES_TO_FIELD,
          'Applies_To',
          'PORTAL_STAFF_MATERIAL_APPLIES_TO_FIELD',
        ),
        outcome: safeName(env.PORTAL_STAFF_MATERIAL_OUTCOME_FIELD, 'Outcome', 'PORTAL_STAFF_MATERIAL_OUTCOME_FIELD'),
        needsInsulation: safeName(
          env.PORTAL_STAFF_MATERIAL_INSULATION_FIELD,
          'Needs_Insulation_Check',
          'PORTAL_STAFF_MATERIAL_INSULATION_FIELD',
        ),
        note: safeName(env.PORTAL_STAFF_MATERIAL_NOTE_FIELD, 'Underwriter_Note', 'PORTAL_STAFF_MATERIAL_NOTE_FIELD'),
        active: safeName(env.PORTAL_STAFF_MATERIAL_ACTIVE_FIELD, 'Active', 'PORTAL_STAFF_MATERIAL_ACTIVE_FIELD'),
      }),
      // Fields of Insured_Premises.
      fields: Object.freeze({
        wallMaterial: safeName(
          env.PORTAL_STAFF_WALL_MATERIAL_FIELD,
          'Wall_Material',
          'PORTAL_STAFF_WALL_MATERIAL_FIELD',
        ),
        roofMaterial: safeName(
          env.PORTAL_STAFF_ROOF_MATERIAL_FIELD,
          'Roof_Material',
          'PORTAL_STAFF_ROOF_MATERIAL_FIELD',
        ),
        wallInsulation: safeName(
          env.PORTAL_STAFF_WALL_INSULATION_FIELD,
          'Wall_Insulation_Type',
          'PORTAL_STAFF_WALL_INSULATION_FIELD',
        ),
        roofInsulation: safeName(
          env.PORTAL_STAFF_ROOF_INSULATION_FIELD,
          'Roof_Insulation_Type',
          'PORTAL_STAFF_ROOF_INSULATION_FIELD',
        ),
        result: safeName(
          env.PORTAL_STAFF_CONSTRUCTION_RESULT_FIELD,
          'Construction_Result',
          'PORTAL_STAFF_CONSTRUCTION_RESULT_FIELD',
        ),
        reason: safeName(
          env.PORTAL_STAFF_CONSTRUCTION_REASON_FIELD,
          'Construction_Result_Reason',
          'PORTAL_STAFF_CONSTRUCTION_REASON_FIELD',
        ),
      }),
    }),
    // Where a customer lands after paying a STAFF payment link: a neutral "Payment received" page with no sign-in and no member portal (the customer
    // pays on their own device). Also switches on GET /staff/payment-status, which the widget polls. Off unless 'true': staff links then return to the
    // member portal's payment-return page, as before. The path is under the portal origin; pair with the client's VITE_PORTAL_STAFF_PAYMENT_RETURN.
    staffPaymentReturn: Object.freeze({
      enabled: env.PORTAL_STAFF_PAYMENT_RETURN_ENABLED === 'true',
      path: (() => {
        const p = String(env.PORTAL_STAFF_PAYMENT_RETURN_PATH || '/app/#/payment-received').trim();
        if (!/^\/(?!\/)[A-Za-z0-9\-_./#]{0,120}$/.test(p))
          throw new Error('PORTAL_STAFF_PAYMENT_RETURN_PATH must be a path such as /app/#/payment-received');
        return p;
      })(),
    }),
  });
}

module.exports = { loadConfig };

'use strict';
const express = require('express');
const { HttpError } = require('./errors');
const { createLoqate } = require('./loqate');
const { createCourses } = require('./courses');
const { createRateLimiter, clientKey } = require('./rateLimit');
const { registerRecordRoutes, createCrmClient, createRecordLists } = require('./records');
const { registerProfessionalRegisterRoutes } = require('./professionalRegister');
const { registerBusinessListingRoutes } = require('./businessListings');
const { registerWebsiteMediaRoutes } = require('./websiteMedia');
const { registerRenewalAccountRoutes } = require('./renewalAccount');
const { registerProfileRoutes } = require('./profile');
const { registerAutoRenewRoutes } = require('./autoRenew');
const { registerCheckoutRoutes } = require('./checkout');
const { registerDocumentRoutes, createDocuments } = require('./documents');
const { registerDiagnosticsRoutes } = require('./diagnostics');
const { registerPublicSchoolVerification } = require('./publicSchoolVerification');
const { registerVoucherRoutes } = require('./vouchers');
const { registerDraftRoutes } = require('./crmDrafts');
const { registerSchoolRoutes, createSchoolRouter } = require('./schoolServices');
const { registerStaffRoutes } = require('./staff');
const { registerWebsiteSyncRoute } = require('./websiteSyncRoute');
const { createStaffAudit } = require('./staffAudit');
const { createStaffTabs } = require('./staffTabs');
const { createStaffSchools } = require('./staffSchools');
const { createStaffProfile } = require('./staffProfile');
const { createStaffRenewals } = require('./staffRenewals');
const { createStaffDocuments } = require('./staffDocuments');
const { createStaffAccount } = require('./staffAccount');
const { createStaffRegister } = require('./staffRegister');
const { createStaffPayments } = require('./staffPayments');
const { registerMediaRoutes } = require('./media');
const { createRiskChecks } = require('./riskChecks');
const { createCreatorReader } = require('./creatorReports');
const { createStripeReader } = require('./stripeRead');
const { createCancellationQuotes } = require('./cancellationQuote');
const { createCancellationConfirm } = require('./cancellationConfirm');
const { createStripeWriter } = require('./stripeWrite');
const { createCrmWriter } = require('./crmWrite');
const { readBuildInfo } = require('./buildInfo');

const TEXT_MIN = 3;
const TEXT_MAX = 100;
const ID_PATTERN = /^[A-Za-z0-9|._:-]{1,100}$/;

function cleanText(value) {
  // eslint-disable-next-line no-control-regex
  return String(value ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function createApp({
  config,
  getCrmHeaders,
  fetchImpl = fetch,
  now = Date.now,
  log = console.log,
  addressLimit = 60,
  addressWindowMs = 60 * 1000,
  getCurrentUser,
  getWorkdriveHeaders,
  getUserManagement,
  getTabStore,
  getCreatorHeaders,
  getAnalyticsHeaders,
  accreditationSleep,
  discountRequestFor = null,
  buildInfo = readBuildInfo(),
}) {
  const loqate = createLoqate({ config, fetchImpl, log });
  const courses = createCourses({ config, getCrmHeaders, fetchImpl, now, log });
  const addressLimiter = createRateLimiter({ limit: addressLimit, windowMs: addressWindowMs, now });
  const app = express();
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    res.set('X-Content-Type-Options', 'nosniff');
    next();
  });
  // Read-only function: reject anything but GET before any route logic runs.
  app.use((req, res, next) => {
    if (
      req.method !== 'GET' &&
      !req.path.startsWith('/portal/checkout') &&
      !req.path.startsWith('/stripe/webhook') &&
      !req.path.startsWith('/public/quote') &&
      !req.path.startsWith('/portal/drafts') &&
      !req.path.startsWith('/portal/management') &&
      !req.path.startsWith('/staff') &&
      !req.path.startsWith('/sync/website') &&
      !req.path.startsWith('/portal/media') &&
      !req.path.startsWith('/portal/profile') &&
      !req.path.startsWith('/portal/auto-renew') &&
      !req.path.startsWith('/portal/register') &&
      !req.path.startsWith('/portal/business') &&
      !req.path.startsWith('/portal/website-media')
    )
      return next(new HttpError(405, 'METHOD_NOT_ALLOWED', 'Method not allowed.'));
    return next();
  });

  const handle = fn => async (req, res, next) => {
    try {
      await fn(req, res);
    } catch (err) {
      next(err);
    }
  };
  const limitAddress = (req, res, next) =>
    addressLimiter(clientKey(req))
      ? next()
      : next(new HttpError(429, 'RATE_LIMIT', 'Too many requests. Please wait a moment and try again.'));

  // `build` says which commit was deployed (see buildInfo.js), so a stale deployment can be told from a current one.
  app.get('/health', (req, res) => res.json({ ok: true, ...(buildInfo ? { build: buildInfo } : {}) }));

  app.get(
    '/courses',
    handle(async (req, res) => {
      res.json({ courses: await courses.listActiveGti(req) });
    }),
  );

  app.get(
    '/address/find',
    limitAddress,
    handle(async (req, res) => {
      const text = cleanText(req.query.text);
      if (text.length < TEXT_MIN || text.length > TEXT_MAX) {
        throw new HttpError(400, 'INVALID_REQUEST', `Enter between ${TEXT_MIN} and ${TEXT_MAX} characters to search.`);
      }
      const container = req.query.container === undefined ? '' : String(req.query.container);
      if (container && !ID_PATTERN.test(container))
        throw new HttpError(400, 'INVALID_REQUEST', 'Invalid address group.');
      res.json({ items: await loqate.find(text, container) });
    }),
  );

  // Where an address is, for the pin on the training centre map. A point or null; the school confirms or moves it on the map.
  app.get(
    '/address/geocode',
    limitAddress,
    handle(async (req, res) => {
      const location = cleanText(req.query.location);
      if (location.length < 5 || location.length > 300)
        throw new HttpError(400, 'INVALID_REQUEST', 'Enter the address to locate.');
      const country = cleanText(req.query.country).slice(0, 60);
      res.json({ coordinates: await loqate.geocode(country, location) });
    }),
  );

  app.get(
    '/address/retrieve',
    limitAddress,
    handle(async (req, res) => {
      const id = req.query.id === undefined ? '' : String(req.query.id);
      if (!ID_PATTERN.test(id)) throw new HttpError(400, 'INVALID_REQUEST', 'Invalid address.');
      res.json({ address: await loqate.retrieve(id) });
    }),
  );

  const riskChecks = createRiskChecks({
    config: config.risk,
    getAnalyticsHeaders,
    getCreatorHeaders,
    fetchImpl,
    now,
    log,
  });
  registerSchoolRoutes(app, {
    enabled: config.schoolServicesEnabled,
    writesEnabled: config.schoolWritesEnabled,
    getCurrentUser,
    getCrmHeaders,
    getCreatorHeaders,
    config,
    fetchImpl,
  });
  registerMediaRoutes(app, {
    enabled: config.schoolMediaEnabled,
    getCurrentUser,
    getCrmHeaders,
    config,
    fetchImpl,
  });
  registerPublicSchoolVerification(app, {
    enabled: config.publicVerificationEnabled,
    registrationModule: config.schoolRegistrationModule,
    registrationField: config.schoolRegistrationField,
    registrationCodeEnabled: config.schoolRegistrationCodeEnabled,
    registrationCodeField: config.schoolRegistrationCodeField,
    activeStatus: config.schoolActiveStatus,
    getCrmHeaders,
    crmApiDomain: config.crmApiDomain,
    fetchImpl,
    now,
  });
  registerRecordRoutes(app, {
    enabled: config.recordsEnabled,
    getCurrentUser,
    getCrmHeaders,
    crmApiDomain: config.crmApiDomain,
    fetchImpl,
    hideDrafts: config.crmDraftsEnabled,
    dashboardStagesEnabled: config.dashboardStagesEnabled,
    schoolActiveStatus: config.schoolActiveStatus,
    draftStatus: config.draftStatus,
    savedByIdEnabled: config.savedByIdEnabled,
  });
  registerProfileRoutes(app, {
    enabled: config.recordsEnabled && config.profileEnabled,
    getCurrentUser,
    getCrmHeaders,
    crmApiDomain: config.crmApiDomain,
    fetchImpl,
    now,
  });
  registerAutoRenewRoutes(app, {
    enabled: config.recordsEnabled,
    autoRenewOptOut: config.autoRenewOptOut,
    getCurrentUser,
    getCrmHeaders,
    crmApiDomain: config.crmApiDomain,
    fetchImpl,
    now,
  });
  registerProfessionalRegisterRoutes(app, {
    enabled: config.recordsEnabled && config.registerEnabled,
    writesEnabled: config.registerWritesEnabled,
    module: config.registerModule,
    membershipNumberField: config.registerMembershipNumberField,
    getCurrentUser,
    getCrmHeaders,
    crmApiDomain: config.crmApiDomain,
    fetchImpl,
    now,
    config,
    log,
  });
  registerBusinessListingRoutes(app, {
    enabled: config.recordsEnabled && config.registerEnabled && config.businessListingsEnabled,
    writesEnabled: config.businessListingWritesEnabled,
    entryModule: config.registerModule,
    module: config.businessListingModule,
    maxListings: config.registerMaxListings,
    getCurrentUser,
    getCrmHeaders,
    crmApiDomain: config.crmApiDomain,
    fetchImpl,
    now,
    config,
    log,
  });
  registerWebsiteMediaRoutes(app, {
    enabled: config.websiteSyncEnabled,
    entryModule: config.registerModule,
    listingModule: config.businessListingModule,
    getCurrentUser,
    getCrmHeaders,
    crmApiDomain: config.crmApiDomain,
    fetchImpl,
    now,
    config,
    log,
  });
  registerRenewalAccountRoutes(app, {
    enabled: config.recordsEnabled && config.renewalAccountEnabled,
    getCurrentUser,
    getCrmHeaders,
    crmApiDomain: config.crmApiDomain,
    fetchImpl,
  });
  registerVoucherRoutes(app, {
    enabled: config.vouchersEnabled,
    getCurrentUser,
    getCrmHeaders,
    crmApiDomain: config.crmApiDomain,
    fetchImpl,
    module: config.voucherModule,
    now,
  });
  const checkout = registerCheckoutRoutes(app, {
    publicQuotesEnabled: config.publicQuotesEnabled,
    discountsEnabled: config.discountsEnabled,
    voucherRedemptionEnabled: config.voucherRedemptionEnabled,
    discountReferenceField: config.discountReferenceField,
    discountRequestFor,
    membershipChangesEnabled: config.membershipChangesEnabled,
    insuranceChangesEnabled: config.insuranceChangesEnabled,
    insuranceChangesWritesEnabled: config.insuranceChangesWritesEnabled,
    insuranceChangesPaymentEnabled: config.insuranceChangesPaymentEnabled,
    revisionNamePrefix: config.revisionNamePrefix,
    staffPaymentLinksEnabled: config.staffPaymentLinksEnabled,
    staffPaymentReturn: config.staffPaymentReturn,
    staffConstruction: config.staffConstruction,
    staffRules: config.staffRules,
    staffReferralBlock: config.staffReferralBlock,
    staffPaymentsEnabled: config.staffPaymentsEnabled,
    staffVouchersEnabled: config.staffVouchersEnabled,
    membershipUpgradeEnabled: config.membershipUpgradeEnabled,
    combinedFlowEnabled: config.combinedFlowEnabled,
    creatorReader: createCreatorReader({
      getCreatorHeaders,
      creatorApiDomain: config.creatorApiDomain,
      creatorAccountOwner: config.creatorAccountOwner,
      creatorAppLinkName: config.creatorPaymentsAppLinkName,
      fetchImpl,
    }),
    enabled: config.billingEnabled,
    getCurrentUser,
    getCrmHeaders,
    crmApiDomain: config.crmApiDomain,
    stripeKey: config.stripeSecretKey,
    publicOrigin: config.portalPublicOrigin,
    riskChecks,
    exclusionFlags: config.floodExclusionFlags,
    foldMonthlyAdminFeeEnabled: config.foldMonthlyAdminFeeEnabled,
    autoRenewOptOut: config.autoRenewOptOut,
    renewalBillingEnabled: config.renewalBillingEnabled,
    renewalRatingEnabled: config.renewalRatingEnabled,
    editSubmittedEnabled: config.editSubmittedEnabled,
    fetchImpl,
    now,
  });
  const drafts = registerDraftRoutes(app, {
    enabled: config.crmDraftsEnabled,
    getCurrentUser,
    getCrmHeaders,
    crmApiDomain: config.crmApiDomain,
    config,
    fetchImpl,
    listCourses: req => courses.listActiveGti(req),
    expirePaymentSession: (recordId, sessionId) => checkout.expireAccreditationSessions(recordId, sessionId),
    sleep: accreditationSleep,
  });
  // The staff cancellation quote (read only) and confirm (ends the Stripe subscription and refunds). Confirm needs its own switch, a test key and the
  // CRM cancellation module (cancellationConfirm.js); the quote it relies on is the one above.
  const crmClient = createCrmClient({ getCrmHeaders, crmApiDomain: config.crmApiDomain, fetchImpl });
  const crmRead = crmClient.call;
  const staffCancellationQuote = createCancellationQuotes({
    enabled: config.cancellationsEnabled,
    call: crmRead,
    stripeGet: createStripeReader({ stripeKey: config.stripeSecretKey, fetchImpl }),
    staffContact: checkout.staffContact,
    now,
  });
  const cancellationConfirm = createCancellationConfirm({
    enabled: config.cancellationsEnabled && config.cancellationWritesEnabled,
    stripeKey: config.stripeSecretKey,
    call: crmRead,
    crmWriter: createCrmWriter({ getCrmHeaders, crmApiDomain: config.crmApiDomain, fetchImpl }),
    stripeGet: createStripeReader({ stripeKey: config.stripeSecretKey, fetchImpl }),
    stripeWriter: createStripeWriter({ stripeKey: config.stripeSecretKey, fetchImpl }),
    quoteFor: staffCancellationQuote,
    now,
    log,
  });
  const staffAudit = createStaffAudit({
    crmWriter: createCrmWriter({ getCrmHeaders, crmApiDomain: config.crmApiDomain, fetchImpl }),
    now,
  });
  const staffRegister = config.staffRegisterEnabled
    ? createStaffRegister({
        call: crmRead,
        crmWriter: createCrmWriter({ getCrmHeaders, crmApiDomain: config.crmApiDomain, fetchImpl }),
        staffContact: checkout.staffContact,
        audit: staffAudit,
        entryModule: config.registerModule,
        listingModule: config.businessListingModule,
        maxListings: config.registerMaxListings,
        syncEnabled: config.websiteSyncEnabled,
        now,
      })
    : null;
  const staffRegisterActions = staffRegister
    ? {
        staffRegisterRead: staffRegister.staffRegisterRead,
        staffListingSave: staffRegister.staffListingSave,
        staffUnpublish: (req, args) => staffRegister.staffSetUnpublished(req, args, true),
        staffRepublish: (req, args) => staffRegister.staffSetUnpublished(req, args, false),
        staffGrantEnhanced: staffRegister.staffGrantEnhanced,
        staffRetrySync: staffRegister.staffRetrySync,
      }
    : {};
  // The customer's school handlers for a Contact staff chose, on the customer's own writes switch (the same rules, so the same off switch).
  const staffSchools = config.staffSchoolsEnabled
    ? createStaffSchools({
        call: crmRead,
        crmWriter: createCrmWriter({ getCrmHeaders, crmApiDomain: config.crmApiDomain, fetchImpl }),
        staffContact: checkout.staffContact,
        audit: staffAudit,
        schoolRouter: createSchoolRouter({
          enabled: true,
          writesEnabled: config.schoolWritesEnabled,
          getCurrentUser,
          getCrmHeaders,
          getCreatorHeaders,
          config,
          fetchImpl,
        }),
        activeStatus: config.schoolActiveStatus,
        registrationCodeEnabled: config.schoolRegistrationCodeEnabled,
        registrationCodeField: config.schoolRegistrationCodeField,
        writesEnabled: config.schoolWritesEnabled,
      })
    : null;
  const staffSchoolActions = staffSchools
    ? {
        schoolsGuard: staffSchools.guard,
        schoolRouter: staffSchools.schoolRouter,
        staffPendingVerification: staffSchools.staffPendingVerification,
        staffVerifyCentre: staffSchools.staffVerifyCentre,
      }
    : {};
  const staffActions = {
    ...checkout,
    ...(config.staffSchoolsEnabled ? staffSchoolActions : {}),
    ...(config.staffAddressEnabled
      ? {
          // The same checks as the customer's /address routes, for a staff request (signed, role checked, rate limited by the staff layer).
          async staffAddressFind(req, { query }) {
            const text = cleanText(query.text);
            if (text.length < TEXT_MIN || text.length > TEXT_MAX)
              throw new HttpError(
                400,
                'INVALID_REQUEST',
                `Enter between ${TEXT_MIN} and ${TEXT_MAX} characters to search.`,
              );
            const container = query.container === undefined ? '' : String(query.container);
            if (container && !ID_PATTERN.test(container))
              throw new HttpError(400, 'INVALID_REQUEST', 'Invalid address group.');
            return { items: await loqate.find(text, container) };
          },
          async staffAddressRetrieve(req, { query }) {
            const id = query.id === undefined ? '' : String(query.id);
            if (!ID_PATTERN.test(id)) throw new HttpError(400, 'INVALID_REQUEST', 'Invalid address.');
            return { address: await loqate.retrieve(id) };
          },
        }
      : {}),
    ...(config.staffRegisterEnabled ? staffRegisterActions : {}),
    ...(config.staffContactEnabled
      ? createStaffProfile({
          call: crmRead,
          crmWriter: createCrmWriter({ getCrmHeaders, crmApiDomain: config.crmApiDomain, fetchImpl }),
          staffContact: checkout.staffContact,
          audit: staffAudit,
          now,
          dashboardStagesEnabled: config.dashboardStagesEnabled,
        })
      : {}),
    ...(config.staffRenewalsEnabled
      ? createStaffRenewals({
          call: crmRead,
          crmWriter: createCrmWriter({ getCrmHeaders, crmApiDomain: config.crmApiDomain, fetchImpl }),
          staffContact: checkout.staffContact,
          audit: staffAudit,
          autoRenewOptOut: config.autoRenewOptOut,
          now,
        })
      : {}),
    ...(config.staffDocumentsEnabled
      ? createStaffDocuments({
          docs: createDocuments({
            getCrmHeaders,
            getWorkdriveHeaders,
            crmApiDomain: config.crmApiDomain,
            workdriveApiDomain: config.workdriveApiDomain,
            fetchImpl,
          }),
          staffContact: checkout.staffContact,
          audit: staffAudit,
          workdriveApiDomain: config.workdriveApiDomain,
          getWorkdriveHeaders,
          fetchImpl,
        })
      : {}),
    ...(config.staffTabsEnabled && getTabStore
      ? createStaffTabs({
          // The store is opened per request, so the Catalyst cache sees that request's credentials.
          getStore: getTabStore,
          now,
        })
      : {}),
    ...(config.staffAccountEnabled && getUserManagement
      ? createStaffAccount({
          getUserManagement,
          staffContact: checkout.staffContact,
          audit: staffAudit,
          publicOrigin: config.portalPublicOrigin,
          now,
        })
      : {}),
    ...(config.staffPaymentsEnabled
      ? createStaffPayments({
          call: crmRead,
          lists: createRecordLists({
            call: crmRead,
            hideDrafts: config.crmDraftsEnabled,
            draftStatus: config.draftStatus,
          }),
          staffContact: checkout.staffContact,
          voucherModule: config.voucherModule,
          vouchersEnabled: config.vouchersEnabled,
          now,
        })
      : {}),
    staffCancellationQuote,
    staffCancellationConfirm: cancellationConfirm.confirm,
    staffCancellationRetry: cancellationConfirm.retry,
  };
  registerStaffRoutes(app, {
    enabled: config.staffApiEnabled,
    secrets: config.staffApiSecrets,
    roles: config.staffApiRoles,
    actions: staffActions,
    draftsRouter: drafts.router,
    windowSeconds: config.staffApiWindowSeconds,
    getCrmHeaders,
    crmApiDomain: config.crmApiDomain,
    fetchImpl,
    now,
    log,
  });
  // A9 (the CRM's nightly function): a signed route, its own secret, no staff identity involved (see websiteSyncRoute.js).
  registerWebsiteSyncRoute(app, {
    enabled: config.websiteSyncEnabled,
    secrets: config.websiteSyncRouteSecrets,
    call: crmRead,
    // T15c: the nightly reconcile route's own bulk sweep needs info.more_records for real pagination - crmRead
    // (crmClient.call) alone discards it, the same way it does for every other caller in this function.
    crmRaw: crmClient.raw,
    writer: createCrmWriter({ getCrmHeaders, crmApiDomain: config.crmApiDomain, fetchImpl }),
    config,
    fetchImpl,
    now,
    log,
  });
  registerDiagnosticsRoutes(app, {
    enabled: config.diagnosticsEnabled,
    allowedEmails: config.diagnosticsEmails,
    allowedDomains: config.diagnosticsDomains,
    getCurrentUser,
    getCrmHeaders,
    crmApiDomain: config.crmApiDomain,
    fetchImpl,
    risk: config.risk,
    getAnalyticsHeaders,
    getCreatorHeaders,
  });
  registerDocumentRoutes(app, {
    enabled: config.documentsEnabled,
    getCurrentUser,
    getCrmHeaders,
    getWorkdriveHeaders,
    crmApiDomain: config.crmApiDomain,
    workdriveApiDomain: config.workdriveApiDomain,
    fetchImpl,
  });
  app.use((req, res, next) => next(new HttpError(404, 'NOT_FOUND', 'Not found.')));
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err instanceof HttpError)
      return res
        .status(err.status)
        .json({ error: err.message, code: err.code, ...(err.details ? { details: err.details } : {}) });
    log('Unhandled error', err && err.name, err && err.message);
    return res.status(500).json({ error: 'Something went wrong.', code: 'INTERNAL' });
  });
  return app;
}

module.exports = { createApp };

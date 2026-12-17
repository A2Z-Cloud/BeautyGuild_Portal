import { DEMO_RECORDS, DEMO_USER } from '../data/demo.js';
import { parseIntegrationConfig, isEnabled } from './config.mjs';
import { createLegacyGateway, IntegrationUnavailableError } from './legacy.mjs';
import { createCatalystAuth } from './catalystAuth.js';
import { resolveViewer } from './viewer.mjs';
import { createHttpClient } from './transport.mjs';

export { IntegrationUnavailableError };
export const integrationConfig = parseIntegrationConfig(import.meta.env);
export const DATA_MODE = integrationConfig.mode;
const gateway = createLegacyGateway(integrationConfig);
// Sign-up email returns to the application (docs/runbooks/catalyst-signup-email.md). Client only: Catalyst sends the email.
const signupRedirectOn = integrationConfig.catalystAuth && import.meta.env.VITE_PORTAL_SIGNUP_REDIRECT === 'true';
const auth = createCatalystAuth(integrationConfig.catalystAuth, { signupRedirect: signupRedirectOn });
const draftsOn =
  integrationConfig.baseConfigured &&
  integrationConfig.catalystAuth &&
  import.meta.env.VITE_PORTAL_CRM_DRAFTS === 'true';
const draftHttp = draftsOn ? createHttpClient({ baseUrl: integrationConfig.apiBaseUrl }) : null;
const draftReq = (path, opts) => (draftHttp ? draftHttp('/portal/drafts' + path, opts) : unavailable('CRM drafts'));
const schoolOn =
  integrationConfig.baseConfigured &&
  integrationConfig.catalystAuth &&
  import.meta.env.VITE_PORTAL_SCHOOL_SERVICES === 'true';
const schoolHttp = schoolOn ? createHttpClient({ baseUrl: integrationConfig.apiBaseUrl }) : null;
const schoolReq = (path, opts) =>
  schoolHttp ? schoolHttp('/portal/management' + path, opts) : unavailable('School and invoice services');
const schoolWritesOn = schoolOn && import.meta.env.VITE_PORTAL_SCHOOL_WRITES === 'true';
const mediaOn =
  integrationConfig.baseConfigured &&
  integrationConfig.catalystAuth &&
  import.meta.env.VITE_PORTAL_SCHOOL_MEDIA === 'true';
const mediaHttp = mediaOn ? createHttpClient({ baseUrl: integrationConfig.apiBaseUrl }) : null;
const mediaReq = (path, opts) =>
  mediaHttp ? mediaHttp('/portal/media' + path, opts) : unavailable('School media uploads');
// Register photo / business logo and gallery uploads (website-sync-portal-spec.md, section 3.1). Gated on the
// backend's own websiteSyncEnabled switch, so this flag should only go on alongside it.
const websiteMediaOn =
  integrationConfig.baseConfigured &&
  integrationConfig.catalystAuth &&
  import.meta.env.VITE_PORTAL_WEBSITE_MEDIA === 'true';
const websiteMediaHttp = websiteMediaOn ? createHttpClient({ baseUrl: integrationConfig.apiBaseUrl }) : null;
const websiteMediaReq = (path, opts) =>
  websiteMediaHttp ? websiteMediaHttp('/portal/website-media' + path, opts) : unavailable('Website image uploads');
const recordsOn =
  integrationConfig.baseConfigured && integrationConfig.catalystAuth && import.meta.env.VITE_PORTAL_RECORDS === 'true';
const recordHttp = recordsOn ? createHttpClient({ baseUrl: integrationConfig.apiBaseUrl }) : null;
const recordReq = path =>
  recordHttp ? recordHttp('/portal/records' + path) : unavailable('Authenticated CRM records');
const registerOn = recordsOn && import.meta.env.VITE_PORTAL_REGISTER === 'true';
const registerWritesOn = registerOn && import.meta.env.VITE_PORTAL_REGISTER_WRITES === 'true';
const registerHttp = registerOn ? createHttpClient({ baseUrl: integrationConfig.apiBaseUrl }) : null;
const businessOn = registerOn && import.meta.env.VITE_PORTAL_BUSINESS_LISTINGS === 'true';
const businessWritesOn = businessOn && import.meta.env.VITE_PORTAL_BUSINESS_LISTING_WRITES === 'true';
const businessHttp = businessOn ? createHttpClient({ baseUrl: integrationConfig.apiBaseUrl }) : null;
const renewalOn = recordsOn && import.meta.env.VITE_PORTAL_RENEWAL_ACCOUNT === 'true';
const renewalHttp = renewalOn ? createHttpClient({ baseUrl: integrationConfig.apiBaseUrl }) : null;
const billingOn =
  integrationConfig.baseConfigured && integrationConfig.catalystAuth && import.meta.env.VITE_PORTAL_BILLING === 'true';
// Signed-out visitors can price a membership (no account, no CRM access); the server also has to have PUBLIC_QUOTES_ENABLED on.
const publicQuotesOn = billingOn && import.meta.env.VITE_PORTAL_PUBLIC_QUOTES === 'true';
const publicHttp = publicQuotesOn ? createHttpClient({ baseUrl: integrationConfig.apiBaseUrl }) : null;
const billingHttp = billingOn ? createHttpClient({ baseUrl: integrationConfig.apiBaseUrl }) : null;
const billingReq = (path, options) =>
  billingHttp ? billingHttp('/portal/checkout' + path, options) : unavailable('Authorised pricing and checkout');
const documentsOn =
  integrationConfig.baseConfigured &&
  integrationConfig.catalystAuth &&
  import.meta.env.VITE_PORTAL_DOCUMENTS === 'true';
const documentHttp = documentsOn ? createHttpClient({ baseUrl: integrationConfig.apiBaseUrl }) : null;
const documentPath = (kind, id) => '/portal/documents/' + encodeURIComponent(kind) + '/' + encodeURIComponent(id);
const profileOn = recordsOn && import.meta.env.VITE_PORTAL_PROFILE === 'true';
const profileHttp = profileOn ? createHttpClient({ baseUrl: integrationConfig.apiBaseUrl }) : null;
const profileReq = (path, options) =>
  profileHttp ? profileHttp('/portal/profile' + path, options) : unavailable('Your contact preferences and details');
// Off until the function's PORTAL_AUTO_RENEW_ENABLED is on (the CRM fields do not exist yet - auto-renewals-spec.md, D9).
const autoRenewOn = recordsOn && import.meta.env.VITE_PORTAL_AUTO_RENEW === 'true';
const autoRenewHttp = autoRenewOn ? createHttpClient({ baseUrl: integrationConfig.apiBaseUrl }) : null;
const autoRenewReq = (path, options) =>
  autoRenewHttp ? autoRenewHttp('/portal/auto-renew' + path, options) : unavailable('Your auto-renewal preference');
const clone = obj => JSON.parse(JSON.stringify(obj));
const unavailable = name => {
  throw new IntegrationUnavailableError(name);
};

// Contact identity is resolved on the server from the verified Catalyst email (src/records.js resolveContact), and every record is
// ownership-checked there. Never pass a Contact ID from the browser to the API.
export const INTEGRATIONS = Object.freeze({
  catalystAuth: integrationConfig.catalystAuth,
  signupRedirect: signupRedirectOn,
  courses: isEnabled(integrationConfig, 'courses'),
  address: isEnabled(integrationConfig, 'address'),
  schoolServices: schoolOn,
  schoolWrites: schoolWritesOn,
  // Per-venue public email and mobile, including changing only those on a paid or verified venue. Off until the function's
  // PORTAL_VENUE_PUBLIC_CONTACT_ENABLED is on and SCHOOL_PUBLIC_EMAIL_FIELD and SCHOOL_PUBLIC_MOBILE_FIELD are set.
  schoolVenuePublicContact: schoolWritesOn && import.meta.env.VITE_PORTAL_VENUE_PUBLIC_CONTACT === 'true',
  schoolMedia: mediaOn,
  websiteMedia: websiteMediaOn,
  crmRecords: recordsOn,
  dashboardStages: recordsOn && import.meta.env.VITE_PORTAL_DASHBOARD_STAGES === 'true',
  professionalRegister: registerOn,
  registerWrites: registerWritesOn,
  businessListings: businessOn,
  businessListingWrites: businessWritesOn,
  renewalAccount: renewalOn,
  // The member's own contact preferences and phone and address (function PORTAL_PROFILE_ENABLED).
  profile: profileOn,
  crmDrafts: draftsOn,
  // The accreditation application writes the V1 record set, so it has its own switch on top of saved drafts.
  crmAccreditation: draftsOn && import.meta.env.VITE_PORTAL_CRM_ACCREDITATION === 'true',
  // Edit a submitted, unpaid accreditation (back to Draft, payment sessions expired). Keep in step with the function's
  // PORTAL_EDIT_SUBMITTED_ENABLED: off there, the edit route answers 404.
  editSubmitted:
    draftsOn &&
    import.meta.env.VITE_PORTAL_CRM_ACCREDITATION === 'true' &&
    import.meta.env.VITE_PORTAL_EDIT_SUBMITTED === 'true',
  // A course that is not a GTi course, typed on the Courses step. Off until the Guild creates the CRM field and the function's
  // ACC_OTHER_COURSE_FIELD names it (docs/delivery/uat-round1-fixes-spec.md).
  otherCourse: draftsOn && import.meta.env.VITE_PORTAL_OTHER_COURSE === 'true',
  // Add a venue to a verified school, save it as a draft and pay for it. Off until Creator handles the additional_venue payment.
  addVenue: schoolWritesOn && billingOn && import.meta.env.VITE_PORTAL_ADD_VENUE === 'true',
  // The map pin on additional venues, including setting only the pin on a paid or verified venue. Off until the function's
  // PORTAL_VENUE_MAP_PIN_ENABLED is on.
  venueMapPin: schoolWritesOn && import.meta.env.VITE_PORTAL_VENUE_MAP_PIN === 'true',
  // Maximum class size per course offering, on the Courses tab and the venue form (spec 176, section 5). Off until the function's
  // SCHOOL_CLASS_SIZE_FIELD names the CRM field.
  classSize: schoolWritesOn && import.meta.env.VITE_PORTAL_CLASS_SIZE === 'true',
  crmContactMapping: recordsOn,
  pricing: false,
  underwriting: false,
  stripeCheckout: billingOn,
  // Pro-rated extra branch and flat items on a current membership. Off until Creator handles the membership_change payment.
  membershipChanges: billingOn && import.meta.env.VITE_PORTAL_MEMBERSHIP_CHANGES === 'true',
  // Changing an insurance policy part way through the term (R3-4). Off until the function's switches and Creator are ready.
  insuranceChanges: billingOn && recordsOn && import.meta.env.VITE_PORTAL_INSURANCE_CHANGES === 'true',
  // Upgrading an Associate membership to Full with insurance, crediting the unused Associate fee. Off until the function's
  // PORTAL_MEMBERSHIP_UPGRADE_ENABLED is on and Creator ends the old Associate subscription (docs/delivery/cancellations-refunds-spec.md).
  membershipUpgrade: billingOn && recordsOn && import.meta.env.VITE_PORTAL_MEMBERSHIP_UPGRADE === 'true',
  // One Membership and Insurance journey in place of separate membership and insurance pages (docs/delivery/combined-membership-flow-spec.md).
  // Off until the function's PORTAL_COMBINED_FLOW_ENABLED is on: a client with it on and a function with it off still sends a level.
  combinedFlow: billingOn && import.meta.env.VITE_PORTAL_COMBINED_FLOW === 'true',
  // The neutral "Payment received" page a customer lands on after paying a staff payment link: no sign-in, no member portal. Off until the
  // function's PORTAL_STAFF_PAYMENT_RETURN_ENABLED is on. Turn it on in the client first, so the page exists when the function starts sending people there.
  staffPaymentReturn: import.meta.env.VITE_PORTAL_STAFF_PAYMENT_RETURN === 'true',
  // The opt-out checkbox at purchase and the account toggle afterwards (docs/delivery/auto-renewals-spec.md, D9, section 10).
  autoRenewOptOut: autoRenewOn,
  publicQuotes: publicQuotesOn,
  policyIssuance: false,
  workdrive: documentsOn,
});
export const portalApi = Object.freeze({
  mode: DATA_MODE,
  integrations: INTEGRATIONS,
  getViewer: () => resolveViewer({ config: integrationConfig, auth, demoUser: DEMO_USER }),
  listRecords: async (kind, recentIds = []) =>
    recordsOn
      ? (
          await recordReq(
            '/?' +
              new URLSearchParams({
                ...(kind ? { kind } : {}),
                ...(recentIds.length ? { recentIds: recentIds.join(',') } : {}),
              }).toString(),
          )
        ).records
      : DATA_MODE === 'demo'
        ? clone(DEMO_RECORDS.filter(r => !kind || r.kind === kind))
        : unavailable('Authenticated CRM record listing'),
  getRecord: async (kind, id) =>
    recordsOn
      ? (await recordReq('/' + encodeURIComponent(kind) + '/' + encodeURIComponent(id))).record
      : DATA_MODE === 'demo'
        ? clone(DEMO_RECORDS.find(r => r.kind === kind && r.id === id) || null)
        : unavailable('Authenticated CRM record retrieval'),
  getMembershipCover: async id =>
    recordsOn
      ? (await recordReq('/membership/' + encodeURIComponent(id) + '/cover')).cover
      : unavailable('Your membership cover'),
  getDashboard: async () => await recordReq('/summary'),
  getMyRegistration: async () =>
    registerHttp ? registerHttp('/portal/register/me') : unavailable('Professional Register'),
  activateRegistration: async () =>
    registerWritesOn
      ? registerHttp('/portal/register/activate', { method: 'POST' })
      : unavailable('Register activation'),
  listMyBusinesses: async () =>
    businessHttp ? (await businessHttp('/portal/business')).listings : unavailable('Business listings'),
  createMyBusiness: async fields =>
    businessWritesOn
      ? businessHttp('/portal/business', { method: 'POST', body: fields })
      : unavailable('Business changes'),
  updateMyBusiness: async (id, fields) =>
    businessWritesOn
      ? businessHttp('/portal/business/' + encodeURIComponent(id), { method: 'PUT', body: fields })
      : unavailable('Business changes'),
  getRenewalAccount: async () =>
    renewalHttp ? (await renewalHttp('/portal/renewal-account')).items : unavailable('Renewal account details'),
  listSchools: async () => (await schoolReq('/schools')).schools,
  getSchoolSection: async (id, section) =>
    schoolReq('/schools/' + encodeURIComponent(id) + '/' + encodeURIComponent(section)),
  getSessionBookings: async (id, sessionId) =>
    schoolReq('/schools/' + encodeURIComponent(id) + '/sessions/' + encodeURIComponent(sessionId) + '/bookings'),
  getCourseOptions: async id => schoolReq('/schools/' + encodeURIComponent(id) + '/course-options'),
  saveClassSize: async (id, offeringId, maximumClassSize) =>
    INTEGRATIONS.classSize
      ? schoolReq(
          '/schools/' + encodeURIComponent(id) + '/course-offerings/' + encodeURIComponent(offeringId) + '/class-size',
          { method: 'PUT', body: { maximumClassSize } },
        )
      : unavailable('Maximum class size changes'),
  saveSchoolQualification: async (id, data) =>
    schoolWritesOn
      ? (await schoolReq('/schools/' + encodeURIComponent(id) + '/qualifications', { method: 'POST', body: data }))
          .qualification
      : unavailable('School qualification changes'),
  saveSchoolVenue: async (id, data) =>
    schoolWritesOn
      ? (await schoolReq('/schools/' + encodeURIComponent(id) + '/venues', { method: 'POST', body: data })).venue
      : unavailable('Adding a venue'),
  saveSchoolVenuePin: async (id, venueId, point) =>
    INTEGRATIONS.venueMapPin
      ? schoolReq('/schools/' + encodeURIComponent(id) + '/venues/' + encodeURIComponent(venueId) + '/pin', {
          method: 'PUT',
          body: { latitude: point.latitude, longitude: point.longitude },
        })
      : unavailable('The venue map pin'),
  saveSchoolVenuePublicContact: async (id, venueId, data) =>
    INTEGRATIONS.schoolVenuePublicContact
      ? schoolReq('/schools/' + encodeURIComponent(id) + '/venues/' + encodeURIComponent(venueId) + '/public-contact', {
          method: 'PUT',
          body: { publicEmail: data.publicEmail, publicMobile: data.publicMobile },
        })
      : unavailable('The venue public contact'),
  removeSchoolVenue: async (id, venueId) =>
    schoolWritesOn
      ? schoolReq('/schools/' + encodeURIComponent(id) + '/venues/' + encodeURIComponent(venueId), { method: 'DELETE' })
      : unavailable('Removing a venue'),
  updateSchoolProfile: async (id, data) =>
    schoolWritesOn
      ? schoolReq('/schools/' + encodeURIComponent(id) + '/profile', { method: 'PUT', body: data })
      : unavailable('School profile changes'),
  addSchoolTutor: async (id, data) =>
    schoolWritesOn
      ? await schoolReq('/schools/' + encodeURIComponent(id) + '/tutors', { method: 'POST', body: data })
      : unavailable('Adding a tutor'),
  createSessionBooking: async (id, sessionId, data) =>
    schoolWritesOn
      ? (
          await schoolReq(
            '/schools/' + encodeURIComponent(id) + '/sessions/' + encodeURIComponent(sessionId) + '/bookings',
            { method: 'POST', body: data },
          )
        ).booking
      : unavailable('Creating a booking'),
  createCourseSession: async (id, data) =>
    schoolWritesOn
      ? (await schoolReq('/schools/' + encodeURIComponent(id) + '/sessions', { method: 'POST', body: data })).session
      : unavailable('Course session creation'),
  getAccountInvoices: async () => (await schoolReq('/invoices')).invoices,
  // The PDF of one invoice (a plain link: the browser sends the sign-in cookie, as it does for documents).
  getInvoicePdfUrl: (id, inline = false) =>
    schoolHttp
      ? integrationConfig.apiBaseUrl +
        '/portal/management/invoices/' +
        encodeURIComponent(id) +
        '/pdf' +
        (inline ? '?inline=1' : '')
      : null,
  getMembershipInvoices: async id => (await schoolReq('/memberships/' + encodeURIComponent(id) + '/invoices')).invoices,
  getMembershipExtensions: async id =>
    (await schoolReq('/memberships/' + encodeURIComponent(id) + '/extensions')).extensions,
  getIdentity: () => auth.currentUser(),
  // The signed-in member's contact details from the CRM, to fill in forms. Resolved on the server from the verified email.
  getMyDetails: async () => (await recordReq('/me')).details,
  getContactPreferences: async () => (await profileReq('/preferences')).preferences,
  saveContactPreferences: async preferences =>
    (await profileReq('/preferences', { method: 'PUT', body: preferences })).preferences,
  saveContactDetails: async details => await profileReq('/details', { method: 'PUT', body: details }),
  getAutoRenew: async () => await autoRenewReq('/'),
  saveAutoRenew: async (service, autoRenew) => await autoRenewReq('/', { method: 'PUT', body: { service, autoRenew } }),
  register: profile => auth.signUp(profile),
  signInEmbed: container => auth.signInEmbed(container),
  // Always uses the email of the verified signed-in user, never a typed address.
  requestPasswordReset: async () => {
    const user = await auth.currentUser();
    return auth.requestPasswordReset(user.email);
  },
  signOut: () => auth.signOut(),
  listCourses: options => gateway.listCourses(options),
  findAddresses: (text, container, options) => gateway.findAddresses(text, container, options),
  retrieveAddress: (id, options) => gateway.retrieveAddress(id, options),
  geocodeAddress: (country, location, options) => gateway.geocodeAddress(country, location, options),
  createDraft: async data => (await draftReq('/', { method: 'POST', body: data })).draft,
  updateDraft: async (service, id, data) =>
    (await draftReq('/' + service + '/' + encodeURIComponent(id), { method: 'PUT', body: data })).draft,
  getDraft: async (service, id) => (await draftReq('/' + service + '/' + encodeURIComponent(id))).draft,
  listDrafts: async (recentIds = []) =>
    (await draftReq(recentIds.length ? '/?recentIds=' + encodeURIComponent(recentIds.join(',')) : '/')).drafts,
  submitAccreditation: async data =>
    (await draftReq('/accreditation/submit', { method: 'POST', body: data })).accreditation,
  editSubmittedAccreditation: async (id, hints = {}) =>
    (await draftReq('/accreditation/' + encodeURIComponent(id) + '/edit', { method: 'POST', body: hints })).draft,
  uploadSchoolMedia: async (type, { fileName, mimeType, dataBase64 }) =>
    mediaOn
      ? await mediaReq('/upload', {
          method: 'POST',
          body: { type, fileName, mimeType, dataBase64 },
        })
      : unavailable('School media uploads'),
  // target: 'register_photo' | 'listing_logo' | 'listing_gallery'. The upload route does the WordPress upload and
  // the CRM write and the website push in one request (website-sync-portal-spec.md section 3.1), so there is no
  // separate save step for the media itself, unlike the school profile's own two-step upload-then-save pattern.
  uploadWebsiteMedia: async (target, { listingId, fileName, mimeType, dataBase64 } = {}) =>
    websiteMediaOn
      ? await websiteMediaReq('', { method: 'POST', body: { target, listingId, fileName, mimeType, dataBase64 } })
      : unavailable('Website image uploads'),
  removeWebsiteMedia: async (target, { listingId, mediaId } = {}) => {
    if (!websiteMediaOn) return unavailable('Website image uploads');
    const params = new URLSearchParams();
    if (listingId) params.set('listingId', listingId);
    if (mediaId != null) params.set('mediaId', mediaId);
    const qs = params.toString();
    return websiteMediaReq('/' + encodeURIComponent(target) + (qs ? '?' + qs : ''), { method: 'DELETE' });
  },
  discardDraft: async (service, id) => draftReq('/' + service + '/' + encodeURIComponent(id), { method: 'DELETE' }),
  checkoutQuote: async params => (await billingReq('/quote?' + new URLSearchParams(params).toString())).quote,
  checkoutQuotePost: async body => (await billingReq('/quote', { method: 'POST', body })).quote,
  publicQuote: async body =>
    publicHttp ? (await publicHttp('/public/quote', { method: 'POST', body })).quote : unavailable('Pricing'),
  submit: async () => unavailable('CRM submission'),
  // After insurance is referred or stopped: join as an Associate instead. Writes the status on the referred record (needs the combined flow switch on the server).
  joinAsAssociate: async policyId =>
    (await billingReq('/join-as-associate', { method: 'POST', body: { policyId } })).joined === true,
  startCheckout: async body => billingReq('/', { method: 'POST', body }),
  // Saves a change as a request for the office (a referral) or as a quoted revision, without paying.
  saveInsuranceChange: async body => billingReq('/insurance-change/revision', { method: 'POST', body }),
  getMembershipChangeOptions: async id =>
    (await billingReq('/membership-options?recordId=' + encodeURIComponent(id))).options,
  resumePayment: async policyId => billingReq('/resume', { method: 'POST', body: { policyId } }),
  getDocuments: async (kind, id, path = '') =>
    documentHttp
      ? documentHttp(documentPath(kind, id) + (path ? '?path=' + encodeURIComponent(path) : ''))
      : unavailable('Authorised document listing'),
  // inline: open a PDF or image in the browser instead of downloading it.
  getDocumentDownloadUrl: (kind, id, fileId, path = '', inline = false) => {
    if (!documentsOn) return null;
    const query = [path ? 'path=' + encodeURIComponent(path) : '', inline ? 'inline=1' : ''].filter(Boolean).join('&');
    return (
      integrationConfig.apiBaseUrl +
      documentPath(kind, id) +
      '/file/' +
      encodeURIComponent(fileId) +
      (query ? '?' + query : '')
    );
  },
});

'use strict';
// The purchases the contract tests run: each is one real checkout request body, plus how the fake CRM should look.
// Shared by metadata-contract.test.js (fake Stripe) and stripe-contract.test.js (real Stripe test mode).
const { IDS } = require('./world');

const INS_OK = {
  insRoute: 'non_salon',
  insMobile: true,
  insEquipmentTier: 5000,
  insStandardConstruction: 'yes',
  insDeclarations: ['no', 'no', 'no', 'no', 'no', 'yes', 'yes'],
  insInformationAccurate: 'yes',
  insQualifiedForTreatments: 'yes',
  insPatchTesting: 'yes',
  insEthicsAccepted: 'yes',
  insDemandsNeedsAccepted: 'yes',
  insNonAdvisedAccepted: 'yes',
};
const LIVE_RENEWAL = { PORTAL_RENEWAL_BILLING_ENABLED: 'true', PORTAL_FOLD_MONTHLY_ADMIN_FEE: 'true' };
const inDays = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const FULL = {
  id: IDS.deal,
  Stage: 'Active',
  Membership_Type: 'Full Member (Non-Salon)',
  Start_Date: '2020-01-01',
  Expiry_Date: '2999-01-01',
};
const ASSOCIATE = { ...FULL, Membership_Type: 'Associate Member' };
const BUY = {
  service: 'membership',
  level: 'associate',
  branch: 'beauty',
  billing: 'annual',
  accepted: 'yes',
  firstName: 'Nia',
  lastName: 'New',
};
const INSURE = {
  service: 'insurance',
  country: 'United Kingdom',
  accepted: 'yes',
  firstName: 'Nia',
  lastName: 'New',
  insurance: INS_OK,
};
const WITH_EMPLOYEE = {
  ...INS_OK,
  insNamedPeopleCover: true,
  insNamedPeople: [{ type: 'employee', firstName: 'Ada', lastName: 'Lee' }],
};

// Each scenario is one real purchase. Several per type, so "sometimes" keys show up.
const JOIN_DETAILS = {
  businessName: 'Nia Nails',
  address1: '1 High Street',
  address2: 'Flat 2',
  town: 'Leeds',
  county: 'Yorkshire',
  postcode: 'LS1 1AA',
};
const DISCOUNTS = { PORTAL_DISCOUNTS_ENABLED: 'true' };
const SCHOOL = [
  {
    id: '1011174000003726033',
    Name: 'ACC - 0155',
    Accreditation_Status: 'Verified',
    Account: { id: '1011174000003698036', name: 'Test Academy' },
  },
];
const UPGRADE = { PORTAL_MEMBERSHIP_UPGRADE_ENABLED: 'true' };
const dayIso = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
// An Associate membership of 90 days ago, bought yearly for GBP 55.00: its unused part is credited when it is upgraded to Full.
const UPGRADING = { ...ASSOCIATE, Start_Date: dayIso(-90), Expiry_Date: dayIso(274) };
const ASSOCIATE_SESSION = {
  id: 'cs_associate',
  mode: 'subscription',
  payment_status: 'paid',
  subscription: 'sub_prev',
  metadata: {
    contact_id: IDS.me,
    membership_start: UPGRADING.Start_Date,
    membership_expiry: UPGRADING.Expiry_Date,
    subscription_type: 'annual',
    base_membership_amount: '55.00',
  },
};
const SCENARIOS = [
  ['membership: new, yearly', { unlinked: true }, BUY],
  [
    'membership: Join page details, branch, add-on',
    { unlinked: true },
    { ...BUY, ...JOIN_DETAILS, branches: 'nails', addons: { badge: 1 } },
  ],
  ['membership: monthly', { unlinked: true }, { ...BUY, billing: 'monthly' }],
  ['membership: renewal', { deals: [ASSOCIATE] }, { ...BUY, previousId: IDS.deal }],
  [
    'membership with insurance: upgrade from Associate, unused fee credited',
    { deals: [UPGRADING], previousDeal: UPGRADING, associateSession: ASSOCIATE_SESSION, env: UPGRADE },
    {
      ...BUY,
      level: 'full_non_salon',
      insurance: INS_OK,
      country: 'United Kingdom',
      previousId: IDS.deal,
      changeType: 'upgrade',
    },
  ],
  [
    'membership with insurance: yearly',
    { unlinked: true },
    { ...BUY, level: 'full_non_salon', insurance: INS_OK, country: 'United Kingdom' },
  ],
  [
    'membership with insurance: monthly',
    { unlinked: true },
    { ...BUY, level: 'full_non_salon', billing: 'monthly', insurance: INS_OK, country: 'United Kingdom' },
  ],
  [
    'membership with insurance: everything at once, monthly (the most keys)',
    { unlinked: true },
    {
      ...BUY,
      ...JOIN_DETAILS,
      level: 'full_non_salon',
      billing: 'monthly',
      branches: 'nails',
      addons: { badge: 1, sticker: 1, certificate: 1 },
      insurance: WITH_EMPLOYEE,
      country: 'United Kingdom',
    },
  ],
  [
    'membership: school referral code, yearly',
    { unlinked: true, env: DISCOUNTS, schools: SCHOOL },
    { ...BUY, code: 'acc 0155' },
  ],
  [
    'membership with insurance: referral code, everything at once, monthly',
    { unlinked: true, env: DISCOUNTS, schools: SCHOOL },
    {
      ...BUY,
      ...JOIN_DETAILS,
      level: 'full_non_salon',
      billing: 'monthly',
      branches: 'nails',
      addons: { badge: 1, sticker: 1, certificate: 1 },
      insurance: WITH_EMPLOYEE,
      country: 'United Kingdom',
      code: 'ACC-0155',
    },
  ],
  ['insurance on its own', { deals: [FULL] }, INSURE],
  ['insurance with a named employee', { deals: [FULL] }, { ...INSURE, insurance: WITH_EMPLOYEE }],
  ['accreditation: yearly', {}, { service: 'accreditation', recordId: IDS.acc }],
  ['accreditation: monthly', { deals: [FULL] }, { service: 'accreditation', recordId: IDS.acc, billing: 'monthly' }],
  ['additional venue', {}, { service: 'additional_venue', recordId: IDS.acc, centreId: IDS.centre }],
  ['membership add-ons', { deals: [FULL] }, { service: 'membership_addon', recordId: IDS.deal, addons: { badge: 2 } }],
  [
    'membership change: an extra branch and a badge',
    { deals: [FULL] },
    { service: 'membership_change', recordId: IDS.deal, branches: 'nails', addons: { badge: 1 } },
  ],
  // The switches that are on in Development. A monthly plan for a linked member carries the policy dates, so these are the cases where
  // the portal once sent subscription_data[cancel_at], which Stripe Checkout rejects (Round 3 smoke test, 8 December 2026). The fake
  // Stripe accepts anything, so only the real-Stripe contract test can fail on a bad parameter.
  [
    'membership with insurance: monthly, linked member, renewal billing and admin fee fold on',
    { env: LIVE_RENEWAL },
    { ...BUY, level: 'full_non_salon', billing: 'monthly', insurance: INS_OK, country: 'United Kingdom' },
  ],
  [
    'membership with insurance: monthly, starting in 30 days (joining fee is one-off, so no anchor), renewal billing on',
    { env: LIVE_RENEWAL },
    {
      ...BUY,
      level: 'full_non_salon',
      billing: 'monthly',
      insurance: INS_OK,
      country: 'United Kingdom',
      start: inDays(30),
    },
  ],
  [
    'accreditation: monthly, renewal billing and admin fee fold on',
    { deals: [FULL], env: LIVE_RENEWAL },
    { service: 'accreditation', recordId: IDS.acc, billing: 'monthly' },
  ],
];

module.exports = { SCENARIOS, UPGRADING, ASSOCIATE_SESSION, UPGRADE, INS_OK, BUY, FULL, ASSOCIATE };

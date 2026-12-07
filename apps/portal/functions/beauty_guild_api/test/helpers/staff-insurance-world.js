'use strict';
// A staff insurance test world: a Full member with no policy yet, the CRM user behind a signed staff request, the Contact the staff member
// chose, and a small Construction_Materials list taken from the Hiscox list (Beauty-Guild-Construction-Materials.csv).
const { world, IDS } = require('./world');

const json = (body, status = 200) => ({ status, ok: status < 400, json: async () => body });
const FULL_DEAL = {
  id: IDS.deal,
  Contact_Name: { id: IDS.me },
  Stage: 'Active',
  Membership_Type: 'Full Member (Non-Salon)',
};
const mat = (n, name, appliesTo, outcome, extra = {}) => ({
  id: '20000000000000' + String(n).padStart(4, '0'),
  Name: name,
  Applies_To: appliesTo,
  Outcome: outcome,
  Needs_Insulation_Check: false,
  Underwriter_Note: '',
  Active: true,
  ...extra,
});
const COMPOSITE =
  'Composite panels/linings - insulation materials of Polyurethane (PUR), Polyisocyanurate (PIR) and/expanded Polystyrene (EPS)';
const MATERIALS = {
  brick: mat(1, 'Brick and block', 'Wall', 'Standard'),
  cob: mat(2, 'Cob (old construction method)', 'Wall', 'Non standard'),
  wallComposite: mat(3, COMPOSITE, 'Wall', 'Refer', { Needs_Insulation_Check: true }),
  wallGlass: mat(4, 'Glass', 'Wall', 'Refer'),
  straw: mat(5, 'Straw bale', 'Wall', 'Decline'),
  slate: mat(6, 'Slate', 'Roof', 'Standard'),
  tile: mat(7, 'Tile (concrete or clay)', 'Roof', 'Standard'),
  lead: mat(8, 'Lead', 'Roof', 'Non standard', { Underwriter_Note: 'due to theft risk' }),
  thatch: mat(9, 'Thatched (reed or fibre)', 'Roof', 'Decline'),
  roofComposite: mat(10, COMPOSITE, 'Roof', 'Refer', { Needs_Insulation_Check: true }),
  stramit: mat(11, 'Stramit', 'Roof', 'Refer'),
  roofGlass: mat(12, 'Glass', 'Roof', 'Non standard'),
  retired: mat(13, 'Old retired roof', 'Roof', 'Standard', { Active: false }),
};
const ids = Object.fromEntries(Object.entries(MATERIALS).map(([k, v]) => [k, v.id]));

function staffInsuranceWorld({ staffId, materials = MATERIALS, policies = [], extraContacts = {} }) {
  const w = world({ deals: [FULL_DEAL] });
  const base = w.fetchImpl;
  w.materialReads = [];
  w.fetchImpl = async (url, init = {}) => {
    url = decodeURIComponent(String(url));
    if (url.includes('/crm/v3/users/'))
      return json({
        users: [
          {
            id: staffId,
            full_name: 'Sam Staff',
            email: 'sam@beautyguild.com',
            status: 'active',
            profile: { name: 'Standard' },
            role: { name: 'Processing' },
          },
        ],
      });
    const c = url.match(/Contacts\/(\d+)\?fields=/);
    if (c)
      return json({
        data: [
          extraContacts[c[1]] || { id: IDS.me, Email: 'alice@example.test', First_Name: 'Alice', Last_Name: 'Test' },
        ],
      });
    const m = url.match(/Construction_Materials\/(\d+)\?fields=/);
    if (m) {
      w.materialReads.push(url);
      const row = Object.values(materials).find(r => r.id === m[1]);
      return row ? json({ data: [row] }) : { status: 204, ok: true, json: async () => ({}) };
    }
    if (url.includes('Insurance_Policy/search')) return json({ data: policies });
    return base(url, init);
  };
  return w;
}

// Non-salon insurance answers that pass every rule, with more than 15% non-standard construction.
const INS_NONSTD = {
  insRoute: 'non_salon',
  insMobile: true,
  insEquipmentTier: 5000,
  insStandardConstruction: 'no',
  insNonStandardOver15: 'yes',
  insDeclarations: ['no', 'no', 'no', 'no', 'no', 'yes', 'yes'],
  insInformationAccurate: 'yes',
  insQualifiedForTreatments: 'yes',
  insPatchTesting: 'yes',
  insEthicsAccepted: 'yes',
  insDemandsNeedsAccepted: 'yes',
  insNonAdvisedAccepted: 'yes',
};
const quoteBody = (insurance = {}, extra = {}) => ({
  service: 'insurance',
  country: 'United Kingdom',
  contactId: IDS.me,
  insurance: { ...INS_NONSTD, ...insurance },
  ...extra,
});

module.exports = { staffInsuranceWorld, MATERIALS, ids, INS_NONSTD, quoteBody, FULL_DEAL, json };

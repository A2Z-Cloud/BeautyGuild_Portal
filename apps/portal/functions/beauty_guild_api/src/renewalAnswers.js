'use strict';
// Rebuilds the answers the rating and rules read from a stored Insurance_Policy, for the renewal rating route (POST /staff/renewal/rate with a
// policyId). The CRM job that re-rates policies ending in 28 to 35 days sends only the ids; the answers live in the policy's own records: its cover
// rows, people, premises and declarations. Some answers are not stored, so each is either derived (the Employers' Liability tier from the premium
// charged, the equipment tier from its sum insured or premium), carried forward (a salon's property covers keep last year's premium) or reported as
// a gap. A gap that stops a reliable rating is `blocking`: the route then says the policy needs a manual review instead of guessing.
const { HttpError } = require('./errors');
const { NOT_IN_FORCE } = require('./cover');
const {
  NON_SALON_EQUIPMENT,
  NON_SALON_EQUIPMENT_NON_STANDARD,
  NON_SALON_EL,
  TREATMENT_EXTENSIONS,
} = require('./insurance');

const uri = s => encodeURIComponent(String(s));
const text = v => (v == null ? '' : String(v).trim());
const lookupId = v => (v && typeof v === 'object' ? String(v.id || '') : text(v));
const yn = v => (/^yes/i.test(text(v)) ? 'yes' : /^no/i.test(text(v)) ? 'no' : '');
const penceOf = v => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Math.round(Number(v) * 100));
// A row that has been replaced, cancelled or not yet confirmed is not part of the cover (same rule as cover.js).
const NOT_CURRENT = new Set([
  'draft',
  'scheduled',
  'cancelled',
  'canceled',
  'superseded',
  'replaced',
  'expired',
  'removed',
]);
const current = row =>
  !NOT_CURRENT.has(
    text(row.Status)
      .replace(/\s*\(rec\)\.?\s*$/i, '')
      .trim()
      .toLowerCase(),
  );
// A salon's property covers cannot be re-rated from a total sum insured (the headings are weighted differently), so they keep last year's premium.
const PROPERTY_CODES = ['CONTENTS', 'MONEY', 'BUILDINGS', 'BUSINESS_INTERRUPTION', 'PROPERTY_AWAY'];

const POLICY_FIELDS = 'Contact,Application_Status,Policy_Type,Annual_Turnover,Annual_Wage_Roll';
const COVER_FIELDS = 'Policy,Cover_Code,Cover_Type,Premium_Net,Sum_Insured,Status';
const PERSON_FIELDS = 'Policy,Name,First_Name,Last_Name,Person_Type,Status';
const PREMISES_FIELDS = 'Policy,Country,Standard_Construction,More_Than_15_Percent_Nonstandard';
const DECLARATION_FIELDS = [
  'Previous_Claims_or_Losses',
  'Bankrupt_or_Insolvent',
  'Known_Claim_Circumstances',
  'Criminal_Convictions',
  'Insurance_Declined',
  'Over_18_and_UK_Domiciled',
  'Supported_Territories_Only',
  'Qualifications_Held',
  'Patch_Testing_Agreed',
];

// call(req, path) is the CRM client. Returns { answers, country, gaps, carried } or throws 404 (not this customer's) or 409 (not in force).
async function rebuildAnswers({ call, req, policyId, contactId }) {
  if (!/^\d{10,25}$/.test(String(policyId || '')))
    throw new HttpError(422, 'INVALID_REQUEST', 'Send a valid policy id.');
  const policy = (await call(req, 'Insurance_Policy/' + policyId + '?fields=' + uri(POLICY_FIELDS)))[0];
  if (!policy || String(policy.id) !== String(policyId) || lookupId(policy.Contact) !== String(contactId))
    throw new HttpError(404, 'NOT_FOUND', 'Policy not found.');
  if (NOT_IN_FORCE.has(text(policy.Application_Status)))
    throw new HttpError(409, 'POLICY_NOT_IN_FORCE', 'This policy is not in force, so it has no renewal to rate.');
  const by = (module, fields, key = 'Policy') =>
    call(
      req,
      module + '/search?criteria=' + uri('(' + key + ':equals:' + policyId + ')') + '&fields=' + uri(fields),
    ).catch(() => null);
  const [coversAll, peopleAll, premises, declarations] = await Promise.all([
    by('Insurance_Extension', COVER_FIELDS),
    by('Insured_People', PERSON_FIELDS),
    by('Insured_Premises', PREMISES_FIELDS),
    by('Declarations', DECLARATION_FIELDS.join(','), 'Insurance_Policy'),
  ]);
  const gaps = [],
    carried = [];
  const gap = (code, message, blocking) => gaps.push({ code, message, blocking });
  if (!coversAll) gap('COVERS_UNREADABLE', "The policy's cover rows could not be read.", true);
  const covers = (coversAll || []).filter(current);
  const people = (peopleAll || []).filter(current);
  const code = c => text(c.Cover_Code);
  const coverOf = c => covers.find(x => code(x) === c);
  const salon = text(policy.Policy_Type) && !/^non/i.test(text(policy.Policy_Type));
  if (!text(policy.Policy_Type)) gap('POLICY_TYPE_MISSING', 'The policy type (Salon or Non Salon) is not set.', true);

  const answers = {
    insSalon: salon,
    insNamedPeopleCover: people.length > 0,
    insNamedPeople: people.map(p => ({
      type: /sub/i.test(text(p.Person_Type)) ? 'subcontractor' : 'employee',
      firstName: text(p.First_Name) || text(p.Name),
      lastName: text(p.Last_Name),
    })),
    insTreatmentExtensions: covers
      .filter(c => code(c).startsWith('TREATMENT_'))
      .map(c => code(c).slice(10).toLowerCase())
      .filter(id => TREATMENT_EXTENSIONS.some(t => t.id === id)),
    insTeachingCover: coverOf('TEACHING_PLUS') ? 'additional' : coverOf('TEACHING') ? 'standard' : '',
  };
  const row = premises && premises[0];
  if (row) {
    answers.insStandardConstruction = yn(row.Standard_Construction);
    answers.insNonStandardOver15 = yn(row.More_Than_15_Percent_Nonstandard);
  } else gap('PREMISES_MISSING', 'No premises record was found, so construction is unchecked.', false);
  const el = coverOf('EMPLOYERS_LIABILITY');

  if (salon) {
    answers.insTurnover = Number(policy.Annual_Turnover) || 0;
    if (!answers.insTurnover) gap('TURNOVER_MISSING', 'The annual turnover is not recorded.', true);
    answers.insSalonEL = Boolean(el);
    if (el) {
      answers.insWageRoll = Number(policy.Annual_Wage_Roll) || 0;
      if (!answers.insWageRoll) gap('WAGE_ROLL_MISSING', 'The wage roll is not recorded.', true);
    }
    for (const c of covers.filter(x => PROPERTY_CODES.includes(code(x)))) {
      const p = penceOf(c.Premium_Net);
      if (p) carried.push({ code: code(c), label: text(c.Cover_Type) || code(c), premiumPence: p });
    }
    if (carried.length)
      gap(
        'PROPERTY_CARRIED_FORWARD',
        "Property covers keep last year's premium: the headings behind them are not stored.",
        false,
      );
  } else {
    const eq = coverOf('BUSINESS_EQUIPMENT');
    if (eq) {
      let tier = Number(eq.Sum_Insured) || 0;
      if (!tier) {
        const p = penceOf(eq.Premium_Net);
        const hit = [...NON_SALON_EQUIPMENT, ...NON_SALON_EQUIPMENT_NON_STANDARD].find(
          t => t.value && Math.round(t.premium * 100) === p,
        );
        tier = hit ? hit.value : 0;
      }
      if (tier) answers.insEquipmentTier = tier;
      else
        gap(
          'EQUIPMENT_TIER_UNKNOWN',
          'The business equipment level is not recorded and the premium matches no level.',
          true,
        );
    }
    if (el) {
      // The tier is not stored; each tier has its own premium, so the premium charged says which it was.
      const p = penceOf(el.Premium_Net);
      const hit = NON_SALON_EL.find(t => Math.round(t.premium * 100) === p);
      answers.insNonSalonEL = true;
      if (hit) answers.insNonSalonELTier = hit.value;
      else gap('EL_TIER_UNKNOWN', "The Employers' Liability premium matches none of the three levels.", true);
    }
  }
  const d = declarations && declarations[0];
  if (d) {
    answers.insDeclarations = DECLARATION_FIELDS.slice(0, 7).map(k => yn(d[k]));
    answers.insQualifiedForTreatments = yn(d.Qualifications_Held);
    answers.insPatchTesting = yn(d.Patch_Testing_Agreed);
  } else gap('DECLARATIONS_MISSING', 'No declarations record was found, so declarations are unchecked.', false);
  return { answers, country: text(row && row.Country), gaps, carried };
}

module.exports = { rebuildAnswers };

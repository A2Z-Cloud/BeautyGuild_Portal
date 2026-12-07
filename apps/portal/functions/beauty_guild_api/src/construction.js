'use strict';
// Construction of the premises, for the STAFF routes only (Staff Workspace round 2 spec, D5, D7, P1). A staff member picks a wall and a roof
// material from the CRM reference list (Construction_Materials). This module turns the two CRM rows into one result. Nothing here trusts
// the browser: the rows are read from the CRM by id (checkout.js) and the outcome always comes from the row, never from the request.
//
// The worse outcome wins: Decline, then Refer, then Non standard, then Standard. Non standard is priced at the non-standard rate and the
// quote carries on. Refer and Decline still return the quote but cannot be paid for until a manager clears the referral.

const OUTCOMES = Object.freeze(['Standard', 'Non standard', 'Refer', 'Decline']);
const RANK = Object.freeze({ Standard: 1, 'Non standard': 2, Refer: 3, Decline: 4 });
// What the Construction_Result picklist calls each outcome.
const RESULT_BY_OUTCOME = Object.freeze({
  Standard: 'Standard',
  'Non standard': 'Non standard',
  Refer: 'Referred',
  Decline: 'Declined',
});
// Composite panels need an insulation answer: these four count as standard, anything else (PUR, PIR, EPS, other, not known) is a Refer.
const STANDARD_INSULATION = Object.freeze(['Rockwool', 'Mineral wool', 'Glass fibre', 'Asbestos']);
// The Wall_Insulation_Type and Roof_Insulation_Type picklist values.
const INSULATION_VALUES = Object.freeze([...STANDARD_INSULATION, 'PUR', 'PIR', 'EPS', 'Other', 'Not known']);

const ticked = v => v === true || v === 'true' || v === 'Yes' || v === 'yes';
const outcomeOf = v => (OUTCOMES.includes(v) ? v : 'Refer'); // an unreadable outcome fails towards a manager, never towards Standard

// The insulation answer as the picklist spells it, or '' when none was given. An answer that is not on the list is 'Not known'.
function insulationValue(raw) {
  const v = String(raw == null ? '' : raw)
    .trim()
    .toLowerCase();
  if (!v) return '';
  return INSULATION_VALUES.find(x => x.toLowerCase() === v) || 'Not known';
}

// "Composite panels/linings - insulation materials of ..." is long; the reason uses the part before the dash.
const shortName = row =>
  String(row.Name || '')
    .split(' - ')[0]
    .trim()
    .slice(0, 60);

// One material (a CRM row) and its insulation answer -> the outcome of that part.
function partOutcome(row, insulation) {
  const base = outcomeOf(row.Outcome);
  if (!ticked(row.Needs_Insulation_Check)) return { outcome: base, note: '' };
  if (!insulation) return { outcome: 'Refer', note: 'insulation not stated' };
  return STANDARD_INSULATION.includes(insulation)
    ? { outcome: 'Standard', note: insulation }
    : { outcome: 'Refer', note: insulation };
}

// wall and roof are Construction_Materials rows; wallInsulation and roofInsulation are picklist values or ''.
function resolve({ wall, roof, wallInsulation = '', roofInsulation = '' }) {
  const parts = [
    { side: 'Wall', row: wall, ...partOutcome(wall, insulationValue(wallInsulation)) },
    { side: 'Roof', row: roof, ...partOutcome(roof, insulationValue(roofInsulation)) },
  ];
  const outcome = parts.reduce((worst, p) => (RANK[p.outcome] > RANK[worst] ? p.outcome : worst), 'Standard');
  // Every part that is not Standard, worst first, for example "Roof: Thatched (reed or fibre) (Decline); Wall: Cob (old construction method) (Non standard)".
  const reason = parts
    .filter(p => p.outcome !== 'Standard')
    .sort((a, b) => RANK[b.outcome] - RANK[a.outcome])
    .map(p => p.side + ': ' + shortName(p.row) + ' (' + p.outcome + (p.note ? ', ' + p.note : '') + ')')
    .join('; ')
    .slice(0, 250);
  return {
    outcome,
    result: RESULT_BY_OUTCOME[outcome],
    reason,
    // Rated at the non-standard rate unless both parts are Standard. A Refer or Decline is rated the same way as an indication only;
    // it cannot be paid for until a manager clears it.
    nonStandard: outcome !== 'Standard',
    refer: outcome === 'Refer' || outcome === 'Decline',
    parts: parts.map(p => ({
      side: p.side,
      id: String(p.row.id),
      name: String(p.row.Name || ''),
      outcome: p.outcome,
      underwriterNote: String(p.row.Underwriter_Note || ''),
    })),
  };
}

module.exports = {
  OUTCOMES,
  RANK,
  RESULT_BY_OUTCOME,
  STANDARD_INSULATION,
  INSULATION_VALUES,
  insulationValue,
  resolve,
  ticked,
};

'use strict';
// The flood and subsidence underwriting rule (flood-subsidence-rules-spec.md, section 3; territory-ipt-vat-spec.md,
// section 5, decision D9), as its own module so the portal and (later) a renewal re-run can call the same rule.
// A basement always refers, regardless of history. Without one, a declared flood or subsidence history no longer
// refers on its own - the policy carries an endorsement instead (4447 for flood, 4448 for subsidence), and the
// customer must tick to confirm they have read it before paying. With no declared history, a postcode check against
// the exception lists held in Creator only runs once the relevant sums insured exceed £50,000: flood counts
// contents, buildings and business interruption; subsidence counts buildings and business interruption only.
const positive = v => Math.max(0, Number(v || 0));
const FLOOD_SUM_KEYS = [
  'insComputers',
  'insEquipment',
  'insStock',
  'insGeneralContents',
  'insTenantImprovements',
  'insRentPayable',
  'insBuildingsSI',
  'insFixturesSI',
  'insRentReceivableSI',
  'insBiIncome',
  'insBiDebts',
];
const SUBSIDENCE_SUM_KEYS = ['insBuildingsSI', 'insFixturesSI', 'insRentReceivableSI', 'insBiIncome', 'insBiDebts'];
const sumsOver50k = (ins, keys) => keys.reduce((t, k) => t + positive(ins[k]), 0) > 50000;

// `required` is the caller's own gate for whether the premises questions apply at all (this codebase's
// `propertyRequired`: salon route with contents cover) - kept out of this module so it has no dependency on the
// rest of insurance.js and stays reusable from a future renewal re-run with its own notion of "required".
function evaluate(ins, required) {
  if (!required)
    return {
      refer: false,
      floodEndorsement: false,
      subsidenceEndorsement: false,
      floodPostcodeNeeded: false,
      subsidencePostcodeNeeded: false,
    };
  const basement = ins.insBasement === 'yes';
  return {
    refer: basement,
    floodEndorsement: !basement && ins.insFloodHistory === 'yes',
    subsidenceEndorsement: ins.insSubsidenceHistory === 'yes',
    floodPostcodeNeeded: !basement && ins.insFloodHistory === 'no' && sumsOver50k(ins, FLOOD_SUM_KEYS),
    subsidencePostcodeNeeded: ins.insSubsidenceHistory === 'no' && sumsOver50k(ins, SUBSIDENCE_SUM_KEYS),
  };
}

module.exports = { evaluate };

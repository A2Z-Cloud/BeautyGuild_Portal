'use strict';

// The flood and subsidence decision table for contents cover (flood-subsidence-rules-spec.md, PR #175),
// including the renewal branches. This module is deliberately pure: the caller supplies the answers and
// the postcode-list outcomes, while riskChecks.js remains responsible for calling Creator.
//
// It sits beside floodSubsidenceRules.js (K8, evaluate(ins, required)), which is what the quote uses
// today. This module adds what K8's evaluate() does not cover yet: renewal rules (D3), skipping the UK
// postcode checks for the Channel Islands and Isle of Man (D4), referring when a required check cannot
// run, and the endorsement wording constants. Folding these into K8's evaluate() needs Karthik's
// agreement, so nothing calls this module yet.
//
// businessType maps to CRM Insurance_Policy.Business_Type: 'new_business' for a New Business policy,
// 'renewal' for a Renewal policy. The caller translates the CRM picklist value; this module accepts
// only the two keys below and rejects anything else.

const THRESHOLD = 50000;

const ENDORSEMENTS = Object.freeze({
  flood: Object.freeze({
    code: '4447',
    risk: 'flood',
    wording:
      'Removal of cover: flood. Notwithstanding any other provision in this section, we will not make any payment for damage caused by flood.',
  }),
  subsidence: Object.freeze({
    code: '4448',
    risk: 'subsidence',
    wording:
      'Removal of cover: subsidence. Notwithstanding any other provision in this section, we will not make any payment for damage caused by subsidence.',
  }),
});

const POSTCODE_RESULTS = new Set(['clear', 'listed', 'unavailable']);
const amount = value => {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
};

function answer(value, name) {
  if (value === true || value === 'yes') return true;
  if (value === false || value === 'no') return false;
  throw new TypeError(name + ' must be a yes/no answer.');
}

function postcodeResult(value, name) {
  if (!POSTCODE_RESULTS.has(value))
    throw new TypeError(name + ' must be clear, listed or unavailable when the postcode check is required.');
  return value;
}

// K8 uses this before calling Creator so a postcode list is queried only when the table requires it.
// evaluateFloodSubsidenceRules returns the same flags alongside the final decision.
function requiredFloodSubsidenceChecks(input = {}) {
  if (!input.contentsSelected)
    return { basementRequired: false, floodPostcodeRequired: false, subsidencePostcodeRequired: false };
  const floodHistory = answer(input.floodHistory, 'floodHistory');
  const subsidenceHistory = answer(input.subsidenceHistory, 'subsidenceHistory');
  const totals = {
    contents: amount(input.totals?.contents),
    buildings: amount(input.totals?.buildings),
    businessInterruption: amount(input.totals?.businessInterruption),
  };
  const floodOverThreshold = totals.contents + totals.buildings + totals.businessInterruption > THRESHOLD;
  const subsidenceOverThreshold = totals.buildings + totals.businessInterruption > THRESHOLD;
  // A renewal with flood history always refers, so the basement answer cannot change the outcome and is
  // not required. It is still needed when the flood total is over the threshold without history.
  const renewalFloodHistory = floodHistory && input.businessType === 'renewal';
  const basementRequired = !renewalFloodHistory && (floodHistory || floodOverThreshold);
  const basement = basementRequired ? answer(input.basement, 'basement') : false;
  const supported = input.postcodeChecksSupported !== false;
  return {
    basementRequired,
    floodPostcodeRequired: supported && !floodHistory && floodOverThreshold && !basement,
    subsidencePostcodeRequired: supported && !subsidenceHistory && subsidenceOverThreshold,
  };
}

function evaluateFloodSubsidenceRules(input = {}) {
  const contentsSelected = Boolean(input.contentsSelected);
  const renewal = input.businessType === 'renewal';
  if (input.businessType !== 'new_business' && !renewal)
    throw new TypeError('businessType must be new_business or renewal.');

  const totals = {
    contents: amount(input.totals?.contents),
    buildings: amount(input.totals?.buildings),
    businessInterruption: amount(input.totals?.businessInterruption),
  };
  const floodTotal = totals.contents + totals.buildings + totals.businessInterruption;
  const subsidenceTotal = totals.buildings + totals.businessInterruption;
  const checks = requiredFloodSubsidenceChecks(input);
  const referrals = [];
  const endorsements = [];
  const refer = (risk, code) => referrals.push({ risk, code });

  if (contentsSelected) {
    const floodHistory = answer(input.floodHistory, 'floodHistory');
    const subsidenceHistory = answer(input.subsidenceHistory, 'subsidenceHistory');
    const postcodeChecksSupported = input.postcodeChecksSupported !== false;

    if (floodHistory) {
      if (renewal) refer('flood', 'FLOOD_HISTORY_RENEWAL');
      else if (answer(input.basement, 'basement')) refer('flood', 'FLOOD_HISTORY_WITH_BASEMENT');
      else endorsements.push(ENDORSEMENTS.flood);
    } else if (floodTotal > THRESHOLD) {
      if (answer(input.basement, 'basement')) refer('flood', 'FLOOD_THRESHOLD_WITH_BASEMENT');
      else if (postcodeChecksSupported) {
        const result = postcodeResult(input.postcodeResults?.flood, 'postcodeResults.flood');
        if (result === 'listed') refer('flood', 'FLOOD_POSTCODE_LISTED');
        if (result === 'unavailable') refer('flood', 'FLOOD_POSTCODE_UNAVAILABLE');
      }
    }

    if (subsidenceHistory) {
      if (renewal) refer('subsidence', 'SUBSIDENCE_HISTORY_RENEWAL');
      else endorsements.push(ENDORSEMENTS.subsidence);
    } else if (subsidenceTotal > THRESHOLD && postcodeChecksSupported) {
      const result = postcodeResult(input.postcodeResults?.subsidence, 'postcodeResults.subsidence');
      if (result === 'listed') refer('subsidence', 'SUBSIDENCE_POSTCODE_LISTED');
      if (result === 'unavailable') refer('subsidence', 'SUBSIDENCE_POSTCODE_UNAVAILABLE');
    }

    return {
      decision: referrals.length ? 'refer' : endorsements.length ? 'endorse' : 'clear',
      endorsements,
      referrals,
      checks,
      postcodeChecksSkipped:
        !postcodeChecksSupported &&
        ((!floodHistory && floodTotal > THRESHOLD && !answer(input.basement, 'basement')) ||
          (!subsidenceHistory && subsidenceTotal > THRESHOLD)),
      totals: { ...totals, flood: floodTotal, subsidence: subsidenceTotal },
    };
  }

  return {
    decision: 'clear',
    endorsements,
    referrals,
    checks,
    postcodeChecksSkipped: false,
    totals: { ...totals, flood: floodTotal, subsidence: subsidenceTotal },
  };
}

module.exports = { ENDORSEMENTS, THRESHOLD, evaluateFloodSubsidenceRules, requiredFloodSubsidenceChecks };

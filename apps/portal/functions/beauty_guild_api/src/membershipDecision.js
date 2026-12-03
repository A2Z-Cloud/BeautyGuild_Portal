'use strict';
// Which membership a customer gets, decided only from their answers (docs/delivery/combined-membership-flow-spec.md, section 2,
// and docs/delivery/territory-ipt-vat-spec.md for the territory rule, decisions D3, D4, D7).
// The customer no longer chooses a level. The portal, the staff API and the draft routes all call this one function, so they cannot disagree.
const { HttpError } = require('./errors');
const { territoryOf, offersFullJourney } = require('./territory');

// Placeholder until the Guild sends its wording. Changing the text here is the only change needed.
const INTERNATIONAL_NO_INSURANCE_TEXT =
  'Insurance is not available outside the UK, so you will join as an International member without insurance.';

// How you work: one or more of these. Four are non-salon; owning or operating a salon is the salon route. Any mix is non-salon
// unless the salon option is ticked (Guild, UAT round 2).
const WORKING = Object.freeze({
  insWorkingFromHome: 'non_salon',
  insMobile: 'non_salon',
  insRentedRoom: 'non_salon',
  insSubcontractor: 'non_salon',
  insSalon: 'salon',
});

// No Membership details step for Associate and International: the membership starts on payment and the pay frequency is chosen on the price panel.
const STEPS_SIMPLE = Object.freeze(['about_you', 'extras', 'review']);
const STEPS_FULL = Object.freeze([
  'about_you',
  'how_you_work',
  'business',
  'cover_options',
  'declarations',
  'extras',
  'review',
]);

const invalid = (code, message) => new HttpError(422, code, message);

// Yes or no, as a boolean or the strings the forms send. Anything else is not an answer.
function yesNo(value) {
  if (value === true || value === 'yes' || value === 'true') return true;
  if (value === false || value === 'no' || value === 'false') return false;
  return null;
}

// "How you work" may arrive as one value, or as the list a multiple choice form sends. The salon route is any list with the salon option in it.
function workingRoute(value) {
  const list = (Array.isArray(value) ? value : value == null || value === '' ? [] : [value]).map(String);
  if (!list.length) throw invalid('MISSING_ANSWER', 'Tell us how you work.');
  if (!list.every(x => Object.hasOwn(WORKING, x)))
    throw invalid('INVALID_WORKING', 'Choose how you work from the list.');
  return list.some(x => WORKING[x] === 'salon') ? 'salon' : 'non_salon';
}

/**
 * @param {{ country?: string, insuranceRequired?: boolean|string, working?: string|string[] }} answers
 * @returns {{ level: 'international'|'associate'|'full_non_salon'|'full_salon', insurance: boolean, route: 'salon'|'non_salon'|null,
 *   territory: 'uk'|'ci'|'iom'|'gi'|'international', steps: readonly string[], message: string|null }}
 */
function decideMembership(answers) {
  const a = answers && typeof answers === 'object' ? answers : {};
  const country = String(a.country || '').trim();
  if (!country) throw invalid('MISSING_ANSWER', 'Tell us where you are based.');
  const territory = territoryOf(country);
  // uk, ci and iom get the full journey and insurance online, at the same rating and cover limits (territory-ipt-vat-spec.md,
  // decision D7). gi and International get the simple journey with no insurance (decisions D3, D4).
  if (!offersFullJourney(territory))
    return {
      level: 'international',
      insurance: false,
      route: null,
      territory,
      steps: STEPS_SIMPLE,
      message: INTERNATIONAL_NO_INSURANCE_TEXT,
    };
  const required = yesNo(a.insuranceRequired);
  if (required === null) throw invalid('MISSING_ANSWER', 'Tell us whether you require insurance.');
  if (!required)
    return { level: 'associate', insurance: false, route: null, territory, steps: STEPS_SIMPLE, message: null };
  const route = workingRoute(a.working);
  return {
    level: route === 'salon' ? 'full_salon' : 'full_non_salon',
    insurance: true,
    route,
    territory,
    steps: STEPS_FULL,
    message: null,
  };
}

module.exports = { decideMembership, INTERNATIONAL_NO_INSURANCE_TEXT, WORKING };

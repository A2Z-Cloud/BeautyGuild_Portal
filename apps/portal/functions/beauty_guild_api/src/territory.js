'use strict';
// The one territory rule (docs/delivery/territory-ipt-vat-spec.md, section 3 and change P1), replacing the separate UK-group
// checks that used to live in membershipDecision.js and insurance.js, and kept in step with the client's own copy
// (apps/portal/src/territory.js). No country is trusted from the browser as a territory directly: this is always derived from the name.
function territoryOf(country) {
  const c = String(country || '')
    .trim()
    .toLowerCase();
  if (
    !c ||
    c === 'united kingdom' ||
    c === 'uk' ||
    c === 'great britain' ||
    ['england', 'scotland', 'wales', 'northern ireland'].includes(c)
  )
    return 'uk';
  if (c.includes('channel island') || c === 'jersey' || c === 'guernsey') return 'ci';
  if (c === 'isle of man') return 'iom';
  if (c === 'gibraltar') return 'gi';
  return 'international';
}
// The full membership and insurance journey, with the insurance question, is offered for these territories only
// (decision D7); Gibraltar and International get the simple, no-insurance journey (decisions D3, D4).
const FULL_TERRITORIES = new Set(['uk', 'ci', 'iom']);
const offersFullJourney = territory => FULL_TERRITORIES.has(territory);

module.exports = { territoryOf, offersFullJourney };

// The client's own copy of the one territory rule (docs/delivery/territory-ipt-vat-spec.md, section 3 and change P1).
// It only decides what the journey shows before the server has answered; the server's functions/beauty_guild_api/src/territory.js
// is kept to the same five values and is the one that is actually trusted.
export function territoryOf(country) {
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
// uk, ci and iom get the full journey with the insurance question (decision D7); gi and International get the
// simple journey with no insurance (decisions D3, D4).
const FULL_TERRITORIES = new Set(['uk', 'ci', 'iom']);
export const offersFullJourney = territory => FULL_TERRITORIES.has(territory);
// The common case: straight from the country the member typed, without a step in between.
export const hasFullJourney = country => offersFullJourney(territoryOf(country));

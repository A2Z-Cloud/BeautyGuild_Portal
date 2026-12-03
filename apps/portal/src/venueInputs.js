// The details of an additional venue (UAT round 1, S12): the same details the main training centre has, plus the courses that run there.
// The server (functions/beauty_guild_api/src/schoolServices.js, readVenue) checks the same rules again.
import { ACCREDITATION_COUNTRIES } from './JourneyConfig.js';
import { UK_COUNTRIES, validate } from './logic.mjs';
import { resolveFields } from './accreditationInputs.js';

const f = (name, label, type = 'text', required = true, extra = {}) => ({ name, label, type, required, ...extra });
const PHONE_HINT = 'Choose the country code, then enter the number without the first 0.';
export const venueCountry = v => String(v.country === 'Other' ? v.countryOther || '' : v.country || '').trim();
export const isUkVenue = v => UK_COUNTRIES.has(venueCountry(v).toLowerCase());

export const VENUE_FIELDS = [
  f('name', 'Venue name'),
  f('country', 'Country', 'select', true, { options: ACCREDITATION_COUNTRIES.map(c => ({ value: c, label: c })) }),
  f('countryOther', 'Country name', 'text', true, { when: v => v.country === 'Other' }),
  f('postcode', 'Postcode', 'text', isUkVenue, { hint: 'Not needed outside the UK.' }),
  f('address1', 'Address line 1'),
  f('address2', 'Address line 2', 'text', false),
  f('address3', 'Address line 3', 'text', false),
  f('town', 'Town / city'),
  f('county', 'County', 'text', false),
  f('email', 'Venue email', 'email'),
  f('publicEmail', 'Public email (optional)', 'email', false, {
    hint: 'Leave blank to use the main centre’s public email.',
    maxLength: 254,
  }),
  f('publicMobile', 'Public mobile (optional)', 'tel', false, {
    hint: 'Leave blank to use the main centre’s public mobile. ' + PHONE_HINT,
    countryFrom: 'country',
    placeholder: '7700 900123',
  }),
  f('mobile', 'Venue mobile', 'tel', true, { hint: PHONE_HINT, countryFrom: 'country', placeholder: '7700 900123' }),
  f('phone', 'Venue telephone', 'tel', false, { hint: PHONE_HINT, countryFrom: 'country', placeholder: '1332 224830' }),
  f('contactName', 'Contact name', 'text', false),
];

export const emptyVenue = () => ({
  name: '',
  country: 'United Kingdom',
  countryOther: '',
  postcode: '',
  address1: '',
  address2: '',
  address3: '',
  town: '',
  county: '',
  email: '',
  publicEmail: '',
  publicMobile: '',
  mobile: '',
  phone: '',
  contactName: '',
  latitude: '',
  longitude: '',
  courseIds: [],
});
// A venue read back from the CRM: a country the form does not list becomes Other plus its name.
export function venueFromDetails(d = {}) {
  const base = { ...emptyVenue(), ...d, courseIds: (d.courseIds || []).map(String) };
  const wanted = String(d.country || '').trim();
  const listed = ACCREDITATION_COUNTRIES.find(c => c !== 'Other' && c.toLowerCase() === wanted.toLowerCase());
  if (!wanted) return { ...base, country: 'United Kingdom' };
  return listed ? { ...base, country: listed } : { ...base, country: 'Other', countryOther: wanted };
}
// Maximum class size: blank, or a whole number of at least 1. The server checks the same.
export const CLASS_SIZE_ERROR = 'Enter a whole number of at least 1.';
export const isClassSize = v =>
  v === '' || v === null || v === undefined || (/^[1-9]\d*$/.test(String(v)) && Number.isSafeInteger(Number(v)));
// What is sent to the server: one country name, and nothing the form does not own. The pin goes only with the map pin switch on.
// Class sizes go only with that switch on, and only for the chosen courses.
export function venuePayload(values, venueId, { mapPin = false, classSize = false } = {}) {
  const { countryOther, latitude, longitude, classSizes, ...rest } = values;
  void countryOther;
  const chosen = (values.courseIds || []).filter(id => Object.hasOwn(classSizes || {}, id));
  return {
    ...rest,
    country: venueCountry(values),
    ...(mapPin ? { latitude: latitude ?? '', longitude: longitude ?? '' } : {}),
    ...(classSize && chosen.length ? { classSizes: Object.fromEntries(chosen.map(id => [id, classSizes[id]])) } : {}),
    ...(venueId ? { venueId } : {}),
  };
}
// The map component's names for a venue's address and pin.
export const venueMapValues = v => ({
  centreAddress1: v.address1,
  centreTown: v.town,
  centreCounty: v.county,
  centrePostcode: v.postcode,
  country: v.country,
  countryOther: v.countryOther,
  centreLatitude: v.latitude,
  centreLongitude: v.longitude,
});
export function venueErrors(values, { classSize = false } = {}) {
  const errors = validate(resolveFields(VENUE_FIELDS, values), values);
  if (classSize && (values.courseIds || []).some(id => !isClassSize((values.classSizes || {})[id])))
    errors.classSizes = CLASS_SIZE_ERROR;
  if (!(values.courseIds || []).length) errors.courseIds = 'Choose at least one course that runs at this venue.';
  return errors;
}
// What a venue's state means to the member. Draft is saved and unpaid; Creator sets Paid; the Guild sets Verified.
export const VENUE_STATE_TEXT = {
  main: 'Main centre',
  draft: 'Saved, awaiting payment',
  paid: 'Paid, awaiting verification',
  verified: 'Verified',
  other: 'With the Guild',
};
// After paying, the venue stays Draft until Creator has the payment. This tab remembers the return from Stripe for an hour so it can say so.
export const CONFIRMING_MS = 60 * 60 * 1000;
export const confirmingKey = id => 'venue_paid_' + id;
export const isConfirming = (paidAt, now = Date.now()) =>
  Boolean(paidAt) && now - Number(paidAt) < CONFIRMING_MS && now >= Number(paidAt);
// The two public contact fields, the only ones a paid or verified venue can change.
export const PUBLIC_CONTACT_FIELDS = VENUE_FIELDS.filter(f => f.name === 'publicEmail' || f.name === 'publicMobile');

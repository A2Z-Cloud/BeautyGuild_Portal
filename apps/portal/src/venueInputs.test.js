import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PUBLIC_CONTACT_FIELDS,
  VENUE_FIELDS,
  emptyVenue,
  venueFromDetails,
  venuePayload,
  venueErrors,
  isClassSize,
  isUkVenue,
  isConfirming,
  CONFIRMING_MS,
} from './venueInputs.js';

const complete = () => ({
  ...emptyVenue(),
  name: 'Grace Studio',
  postcode: 'DE1 1AA',
  address1: '1 Test Street',
  town: 'Derby',
  email: 'studio@example.test',
  mobile: '+44 7700 900123',
  courseIds: ['3000000000001'],
});

test('a complete venue passes, and each required answer is asked for', () => {
  assert.deepEqual(venueErrors(complete()), {});
  for (const name of ['name', 'address1', 'town', 'email', 'mobile', 'postcode'])
    assert.ok(venueErrors({ ...complete(), [name]: '' })[name], name);
  assert.ok(venueErrors({ ...complete(), courseIds: [] }).courseIds);
  assert.ok(venueErrors({ ...complete(), email: 'nope' }).email);
  assert.deepEqual(
    VENUE_FIELDS.filter(f => !f.required).map(f => f.name),
    ['address2', 'address3', 'county', 'publicEmail', 'publicMobile', 'phone', 'contactName'],
  );
});

test('a venue outside the UK needs no postcode, and Other needs a country name', () => {
  assert.equal(isUkVenue(complete()), true);
  const abroad = { ...complete(), country: 'France', postcode: '' };
  assert.equal(isUkVenue(abroad), false);
  assert.deepEqual(venueErrors(abroad), {});
  assert.ok(venueErrors({ ...abroad, country: 'Other', countryOther: '' }).countryOther);
  assert.deepEqual(venueErrors({ ...abroad, country: 'Other', countryOther: 'Narnia' }), {});
});

test('the payload carries one country name and the venue id when editing', () => {
  const other = { ...complete(), country: 'Other', countryOther: 'Narnia' };
  const sent = venuePayload(other, '1000000000009');
  assert.equal(sent.country, 'Narnia');
  assert.equal(sent.venueId, '1000000000009');
  assert.equal('countryOther' in sent, false);
  assert.equal('venueId' in venuePayload(complete()), false);
});

test('the map pin is sent only with the venue map pin switch on, and blank clears it', () => {
  const pinned = { ...complete(), latitude: '52.9', longitude: '-1.4' };
  const off = venuePayload(pinned);
  assert.equal('latitude' in off, false);
  assert.equal('longitude' in off, false);
  const on = venuePayload(pinned, undefined, { mapPin: true });
  assert.equal(on.latitude, '52.9');
  assert.equal(on.longitude, '-1.4');
  const cleared = venuePayload({ ...complete() }, undefined, { mapPin: true });
  assert.equal(cleared.latitude, '');
  assert.equal(cleared.longitude, '');
});

test('the public mobile uses the same country code picker as the venue mobile, and the public email is capped at 254', () => {
  const byName = Object.fromEntries(VENUE_FIELDS.map(f => [f.name, f]));
  assert.equal(byName.publicMobile.type, 'tel');
  assert.equal(byName.publicMobile.countryFrom, byName.mobile.countryFrom);
  assert.equal(byName.publicEmail.maxLength, 254);
  assert.deepEqual(
    PUBLIC_CONTACT_FIELDS.map(f => f.name),
    ['publicEmail', 'publicMobile'],
  );
  // A number from the picker is stored as "+code number", the same as the venue mobile, and passes the same check.
  assert.deepEqual(venueErrors({ ...complete(), publicMobile: '+44 7700 900123' }), {});
});

test('class sizes are sent only with the class size switch on, and only for chosen courses', () => {
  const values = { ...complete(), classSizes: { 3000000000001: '12', 3000000000009: '5' } };
  assert.equal('classSizes' in venuePayload(values), false);
  assert.deepEqual(venuePayload(values, undefined, { classSize: true }).classSizes, { 3000000000001: '12' });
  assert.equal('classSizes' in venuePayload(complete(), undefined, { classSize: true }), false);
});

test('maximum class size is blank or a whole number of at least 1', () => {
  for (const ok of ['', null, undefined, '1', '24', 30]) assert.equal(isClassSize(ok), true, String(ok));
  for (const bad of ['0', '2.5', 'ten', '-3', '1e3']) assert.equal(isClassSize(bad), false, bad);
  const values = { ...complete(), classSizes: { 3000000000001: 'ten' } };
  assert.equal(venueErrors(values).classSizes, undefined);
  assert.ok(venueErrors(values, { classSize: true }).classSizes);
});

test('a venue read from the CRM fills the form, with an unlisted country shown as Other', () => {
  const back = venueFromDetails({ name: 'Studio', country: 'United Kingdom', courseIds: [1, 2] });
  assert.equal(back.country, 'United Kingdom');
  assert.deepEqual(back.courseIds, ['1', '2']);
  const odd = venueFromDetails({ country: 'Narnia' });
  assert.equal(odd.country, 'Other');
  assert.equal(odd.countryOther, 'Narnia');
  assert.equal(venueFromDetails({}).country, 'United Kingdom');
});

test('a return from Stripe counts as confirming for an hour', () => {
  const now = 1_000_000_000_000;
  assert.equal(isConfirming(String(now - 1000), now), true);
  assert.equal(isConfirming(String(now - CONFIRMING_MS - 1), now), false);
  assert.equal(isConfirming('', now), false);
  assert.equal(isConfirming(null, now), false);
});

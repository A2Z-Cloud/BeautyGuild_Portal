import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Field, Notice } from './UiParts.jsx';
import AddressLookup from './components/AddressLookup.jsx';
import LocationConfirm from './components/LocationConfirm.jsx';
import { INTEGRATIONS, portalApi } from './services/api.js';
import {
  PUBLIC_CONTACT_FIELDS,
  VENUE_FIELDS,
  VENUE_STATE_TEXT,
  confirmingKey,
  emptyVenue,
  isConfirming,
  isUkVenue,
  venueErrors,
  venueFromDetails,
  venueMapValues,
  venuePayload,
} from './venueInputs.js';

const readPaidAt = id => {
  try {
    return sessionStorage.getItem(confirmingKey(id));
  } catch {
    return null;
  }
};
// The venue form: the main centre's details plus the courses that run there. Saving keeps it as a draft, so the member can come back and pay.
function VenueForm({ schoolId, courses, venue, onSaved, onCancel }) {
  const [values, setValues] = useState(venue ? venueFromDetails(venue.details) : emptyVenue()),
    [errors, setErrors] = useState({}),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const update = (name, value) => {
    setValues(v => ({ ...v, [name]: value }));
    setErrors(e => ({ ...e, [name]: undefined }));
  };
  const toggle = id =>
    update(
      'courseIds',
      values.courseIds.includes(id) ? values.courseIds.filter(x => x !== id) : [...values.courseIds, id],
    );
  async function save() {
    const found = venueErrors(values, { classSize: INTEGRATIONS.classSize });
    setErrors(found);
    if (Object.keys(found).length) {
      setError('Please complete the highlighted answers.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const payload = venuePayload(values, venue?.id, {
        mapPin: INTEGRATIONS.venueMapPin,
        classSize: INTEGRATIONS.classSize,
      });
      if (!INTEGRATIONS.schoolVenuePublicContact) {
        delete payload.publicEmail;
        delete payload.publicMobile;
      }
      const saved = await portalApi.saveSchoolVenue(schoolId, payload);
      onSaved(saved);
    } catch (e) {
      setError(e.message || 'We could not save the venue. Please try again.');
      setBusy(false);
    }
  }
  const fill = a => {
    for (const [name, key] of [
      ['address1', 'addressLine1'],
      ['address2', 'addressLine2'],
      ['address3', 'addressLine3'],
      ['town', 'town'],
      ['county', 'county'],
      ['postcode', 'postcode'],
    ])
      if (typeof a[key] === 'string') update(name, a[key]);
  };
  return (
    <form
      className="venue-form"
      onSubmit={e => {
        e.preventDefault();
        save();
      }}
    >
      <h3>{venue ? 'Edit venue' : 'Add a venue'}</h3>
      <p className="muted">
        Tell us about the venue and which of your accredited courses run there. Save it now and come back later to pay.
        The venue stays hidden until the Guild has verified it.
      </p>
      <div className="fields-grid">
        {VENUE_FIELDS.filter(
          f =>
            (!['publicEmail', 'publicMobile'].includes(f.name) || INTEGRATIONS.schoolVenuePublicContact) &&
            (!f.when || f.when(values)),
        ).map(f => (
          <React.Fragment key={f.name}>
            <Field
              field={typeof f.required === 'function' ? { ...f, required: Boolean(f.required(values)) } : f}
              value={values[f.name]}
              onChange={update}
              error={errors[f.name]}
              values={values}
            />
            {f.name === 'postcode' && INTEGRATIONS.address && isUkVenue(values) && (
              <AddressLookup query={values.postcode} onSelect={fill} />
            )}
          </React.Fragment>
        ))}
      </div>
      {INTEGRATIONS.venueMapPin && (
        <LocationConfirm
          values={venueMapValues(values)}
          onChange={(name, value) => update(name === 'centreLatitude' ? 'latitude' : 'longitude', value)}
          intro="Drag the pin to this venue. It is used for the map on the Guild website. This step is optional."
        />
      )}
      <fieldset className={'buy-fieldset' + (errors.courseIds ? ' invalid' : '')}>
        <legend>Courses that run at this venue *</legend>
        {courses.length ? (
          courses.map(c => (
            <React.Fragment key={c.id}>
              <label className="check-choice">
                <input type="checkbox" checked={values.courseIds.includes(c.id)} onChange={() => toggle(c.id)} />
                {c.name}
              </label>
              {INTEGRATIONS.classSize && values.courseIds.includes(c.id) && (
                <label className="field">
                  Maximum class size for {c.name} (optional)
                  <input
                    type="number"
                    min="1"
                    step="1"
                    value={(values.classSizes || {})[c.id] ?? ''}
                    onChange={e => update('classSizes', { ...(values.classSizes || {}), [c.id]: e.target.value })}
                  />
                </label>
              )}
            </React.Fragment>
          ))
        ) : (
          <p className="muted">Your school has no accredited courses yet.</p>
        )}
        {errors.courseIds && (
          <small className="error" role="alert">
            {errors.courseIds}
          </small>
        )}
        {errors.classSizes && (
          <small className="error" role="alert">
            {errors.classSizes}
          </small>
        )}
      </fieldset>
      {error && <Notice title="Not saved">{error}</Notice>}
      <div className="journey-nav">
        <button type="button" className="btn btn-secondary" onClick={onCancel} disabled={busy}>
          Cancel
        </button>
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? 'Saving…' : 'Save venue'}
        </button>
      </div>
    </form>
  );
}
// A paid or verified venue: only its map pin can be set here. Everything else is with the Guild.
function VenuePinForm({ schoolId, venue, onSaved, onCancel }) {
  const [point, setPoint] = useState({
      latitude: venue.location.latitude || '',
      longitude: venue.location.longitude || '',
    }),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  async function save() {
    setBusy(true);
    setError('');
    try {
      await portalApi.saveSchoolVenuePin(schoolId, venue.id, point);
      onSaved();
    } catch (e) {
      setError(e.message || 'We could not save the map pin. Please try again.');
      setBusy(false);
    }
  }
  return (
    <form
      className="venue-form"
      onSubmit={e => {
        e.preventDefault();
        save();
      }}
    >
      <h3>Map pin for {venue.name}</h3>
      <LocationConfirm
        values={venueMapValues({ ...venue.location, ...point })}
        onChange={(name, value) =>
          setPoint(p => ({ ...p, [name === 'centreLatitude' ? 'latitude' : 'longitude']: value }))
        }
        intro="Drag the pin to this venue. It is used for the map on the Guild website."
      />
      {error && <Notice title="Not saved">{error}</Notice>}
      <div className="journey-nav">
        <button type="button" className="btn btn-secondary" onClick={onCancel} disabled={busy}>
          Cancel
        </button>
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? 'Saving…' : 'Save map pin'}
        </button>
      </div>
    </form>
  );
}
// A paid or verified venue: only its public email and mobile can be changed here. Everything else is with the Guild.
function VenueContactForm({ schoolId, venue, onSaved, onCancel }) {
  const [values, setValues] = useState({
      country: venue.country || '',
      publicEmail: venue.publicEmail || '',
      publicMobile: venue.publicMobile || '',
    }),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const update = (name, value) => setValues(v => ({ ...v, [name]: value }));
  async function save() {
    setBusy(true);
    setError('');
    try {
      await portalApi.saveSchoolVenuePublicContact(schoolId, venue.id, values);
      onSaved();
    } catch (e) {
      setError(e.message || 'We could not save the public contact. Please try again.');
      setBusy(false);
    }
  }
  return (
    <form
      className="venue-form"
      onSubmit={e => {
        e.preventDefault();
        save();
      }}
    >
      <h3>Public contact for {venue.name}</h3>
      <div className="fields-grid">
        {PUBLIC_CONTACT_FIELDS.map(f => (
          <Field key={f.name} field={f} value={values[f.name]} onChange={update} values={values} />
        ))}
      </div>
      {error && <Notice title="Not saved">{error}</Notice>}
      <div className="journey-nav">
        <button type="button" className="btn btn-secondary" onClick={onCancel} disabled={busy}>
          Cancel
        </button>
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? 'Saving…' : 'Save public contact'}
        </button>
      </div>
    </form>
  );
}
// The Venues tab: the school's centres with where each one has got to, and the form to add another.
export default function VenuesTab({ schoolId, data, onChanged }) {
  const [mode, setMode] = useState(null), // null, 'new', or a venue being edited
    [message, setMessage] = useState(''),
    [confirmRemove, setConfirmRemove] = useState(''),
    [pinFor, setPinFor] = useState(null),
    [contactFor, setContactFor] = useState(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const venues = data.venues || [];
  async function remove(id) {
    setBusy(true);
    setError('');
    try {
      await portalApi.removeSchoolVenue(schoolId, id);
      setConfirmRemove('');
      setMessage('The venue has been removed.');
      onChanged();
    } catch (e) {
      setError(e.message || 'We could not remove the venue. Please try again.');
    } finally {
      setBusy(false);
    }
  }
  if (pinFor)
    return (
      <VenuePinForm
        schoolId={schoolId}
        venue={pinFor}
        onCancel={() => setPinFor(null)}
        onSaved={() => {
          setPinFor(null);
          setMessage('The map pin has been saved.');
          onChanged();
        }}
      />
    );
  if (contactFor)
    return (
      <VenueContactForm
        schoolId={schoolId}
        venue={contactFor}
        onCancel={() => setContactFor(null)}
        onSaved={() => {
          setContactFor(null);
          setMessage('The public contact has been saved.');
          onChanged();
        }}
      />
    );
  if (mode)
    return (
      <VenueForm
        schoolId={schoolId}
        courses={data.courses || []}
        venue={mode === 'new' ? null : mode}
        onCancel={() => setMode(null)}
        onSaved={() => {
          setMode(null);
          setMessage('Your venue has been saved. You can pay for it now, or come back later.');
          onChanged();
        }}
      />
    );
  return (
    <>
      <div className="school-dialog-head">
        <h2>Accredited venues</h2>
        {INTEGRATIONS.addVenue && data.canAdd && (
          <button type="button" className="btn btn-primary" onClick={() => setMode('new')}>
            Add a venue
          </button>
        )}
      </div>
      <p>
        {INTEGRATIONS.addVenue
          ? data.canAdd
            ? 'Add another venue, pay for it, and the Guild will verify it. It stays hidden until then.'
            : 'You can add a venue once your school has been verified.'
          : 'Adding a venue is subject to a separate Guild approval and payment process.'}
      </p>
      {message && <Notice title="Done">{message}</Notice>}
      {error && <Notice title="Not done">{error}</Notice>}
      <div className="school-table-scroll">
        <table className="record-table">
          <thead>
            <tr>
              <th>Venue</th>
              <th>Town</th>
              {INTEGRATIONS.schoolVenuePublicContact && <th>Public email</th>}
              {INTEGRATIONS.schoolVenuePublicContact && <th>Public mobile</th>}
              <th>Courses</th>
              <th>Status</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {venues.map(v => {
              const confirming = v.state === 'draft' && isConfirming(readPaidAt(v.id));
              return (
                <tr key={v.id}>
                  <td>{v.name}</td>
                  <td>{v.town || '—'}</td>
                  {INTEGRATIONS.schoolVenuePublicContact && <td>{v.effectivePublicEmail || '—'}</td>}
                  {INTEGRATIONS.schoolVenuePublicContact && <td>{v.effectivePublicMobile || '—'}</td>}
                  <td>{v.courseCount}</td>
                  <td>
                    {confirming
                      ? 'Payment received, we are confirming it'
                      : VENUE_STATE_TEXT[v.state] || VENUE_STATE_TEXT.other}
                  </td>
                  <td>
                    {v.state === 'draft' && !confirming && INTEGRATIONS.addVenue && (
                      <span className="venue-actions">
                        <Link
                          className="btn btn-primary"
                          to={
                            '/pay/additional_venue/' +
                            encodeURIComponent(schoolId) +
                            '?centreId=' +
                            encodeURIComponent(v.id)
                          }
                        >
                          Pay for this venue
                        </Link>
                        <button type="button" className="text-button" onClick={() => setMode(v)}>
                          Edit
                        </button>
                        {confirmRemove === v.id ? (
                          <>
                            <button type="button" className="text-button" disabled={busy} onClick={() => remove(v.id)}>
                              {busy ? 'Removing…' : 'Yes, remove it'}
                            </button>
                            <button type="button" className="text-button" onClick={() => setConfirmRemove('')}>
                              Keep it
                            </button>
                          </>
                        ) : (
                          <button type="button" className="text-button" onClick={() => setConfirmRemove(v.id)}>
                            Remove
                          </button>
                        )}
                      </span>
                    )}
                    {v.state !== 'draft' && v.location && INTEGRATIONS.venueMapPin && (
                      <button type="button" className="text-button" onClick={() => setPinFor(v)}>
                        {v.location.latitude ? 'Move map pin' : 'Set map pin'}
                      </button>
                    )}
                    {!v.isMain && v.state !== 'draft' && INTEGRATIONS.schoolVenuePublicContact && (
                      <button type="button" className="text-button" onClick={() => setContactFor(v)}>
                        Edit public contact
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
